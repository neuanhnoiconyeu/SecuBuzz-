const {createHash, randomUUID} = require('node:crypto');
const {AuthError} = require('../auth/errors');
const {preferencesPatch, query} = require('./validation');

function createGroupPreferences({db, groups, repositories}) {
    const conversations = repositories.conversations;
    const activeMembers = db.prepare(`
        SELECT m.user_id, coalesce(nullif(p.display_name,''), nullif(u.display_name,''), u.username) AS name
        FROM ConversationMembers m JOIN Users u ON u.user_id=m.user_id
        LEFT JOIN UserProfiles p ON p.user_id=m.user_id
        WHERE m.conversation_id=? AND m.left_at IS NULL
    `);
    const theme = db.prepare('SELECT theme_id FROM ConversationThemes WHERE conversation_id=?');
    const findOperation = db.prepare('SELECT fingerprint FROM ConversationNicknameOperations WHERE conversation_id=? AND actor_user_id=? AND operation_id=?');
    const recordOperation = db.prepare('INSERT INTO ConversationNicknameOperations(conversation_id,actor_user_id,operation_id,fingerprint,change_count,created_at) VALUES(?,?,?,?,?,?)');
    const recordNickname = db.prepare(`INSERT INTO ConversationNicknameEvents
        (event_id,conversation_id,actor_user_id,target_user_id,actor_name,target_name,nickname,created_at)
        VALUES(?,?,?,?,?,?,?,?)`);
    function access(actor, id) {
        const {group} = groups.visibleGroup(actor, id);
        if (!groups.features.groupApi) throw new AuthError('FEATURE_UNAVAILABLE', 503);
        return group;
    }
    function project(id, members, archived) {
        const nicknames = conversations.nicknamesFor([id]).get(id) ?? {};
        return {id, themeId: theme.get(id)?.theme_id ?? 'default', archived,
            nicknames: Object.fromEntries(members.filter(member => Object.hasOwn(nicknames, member.user_id))
                .map(member => [member.user_id, nicknames[member.user_id]]))};
    }
    return {
        get(context, id, input) {
            query(input, []);
            return groups.groupRead(context, actor => {
                const group = access(actor, id);
                return {preferences: project(id, activeMembers.all(id), group.archived_at !== null)};
            });
        },
        update(context, proof, id, body, input) {
            query(input, []);
            return groups.groupWrite(context, proof, (actor, at) => {
                const group = access(actor, id);
                if (group.archived_at !== null) throw new AuthError('CONFLICT', 409);
                const members = activeMembers.all(id);
                const names = new Map(members.map(member => [member.user_id, member.name]));
                const patch = preferencesPatch(body, [...names.keys()], {group: true});
                const edits = Object.entries(patch.nicknames ?? {}).sort(([left], [right]) => left.localeCompare(right));
                const fingerprint = createHash('sha256').update(JSON.stringify([patch.themeId ?? null, edits])).digest('hex');
                const prior = findOperation.get(id, actor, patch.operationId);
                if (prior) {
                    if (prior.fingerprint !== fingerprint) throw new AuthError('IDEMPOTENCY_CONFLICT',409);
                    return {preferences: project(id, members, false), changed: false};
                }
                const themeChanged = patch.themeId !== undefined && patch.themeId !== (theme.get(id)?.theme_id ?? 'default');
                if (themeChanged) conversations.setTheme(id, patch.themeId, actor, at);
                let nicknameChanges = 0;
                for (const [target, nickname] of edits) {
                    if (!conversations.setNickname(id, target, nickname, actor, at)) continue;
                    recordNickname.run(randomUUID(), id, actor, target, names.get(actor), names.get(target), nickname, at);
                    nicknameChanges++;
                }
                recordOperation.run(id, actor, patch.operationId, fingerprint, nicknameChanges, at);
                repositories.audit.insert({actor_user_id: actor, event_type: 'group.preferences.updated', source: 'conversations',
                    subject_id: id, metadata: {operation: 'preferences.updated', outcome: 'confirmed'}});
                return {preferences: project(id, members, false), changed: themeChanged || nicknameChanges > 0};
            });
        }
    };
}
module.exports = {createGroupPreferences};

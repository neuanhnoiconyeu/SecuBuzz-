const {AuthError}=require('../auth/errors');
const {createGroupRepository}=require('../database/groupRepository');
const {createGroupKeyRepository}=require('../e2ee/groupRepository');

/** Metadata may follow either conversation contract. Ciphertext authorization stays with its own service. */
function createMetadataScope({db,conversations,groups}) {
    const repository=groups&&createGroupRepository(db);
    const keys=groups&&createGroupKeyRepository(db);
    const isGroup=id=>repository&&repository.groupRevision(id)!==null;
    const visible=(actor,id)=>{
        const {group}=groups.visibleGroup(actor,id);
        if(group.archived_at!==null)throw new AuthError('NOT_FOUND',404);
        if(!groups.features.groupMessaging)throw new AuthError('FEATURE_UNAVAILABLE',503);
        return {
            canSee:messageId=>Boolean(repository.getPermittedMessage(id,actor,group.history_policy,messageId) && keys.groupProof(id,messageId)),
            active: userId=>repository.getMember(id,userId)?.left_at===null,
        };
    };
    const direct={canSee:()=>true,active:()=>true};
    return {
        read(context,id,work) {
            if(isGroup(id))return groups.groupRead(context,actor=>work(visible(actor,id)));
            return db.transaction(()=>{
                conversations.authorizeInTransaction(context,id,{interaction:true});
                return work(direct);
            }).deferred();
        },
        write(context,proof,id,work) {
            if(isGroup(id))return groups.groupWrite(context,proof,actor=>work(visible(actor,id)));
            return conversations.withInteraction(context,proof,id,()=>work(direct));
        },
        isGroup,
    };
}
module.exports={createMetadataScope};

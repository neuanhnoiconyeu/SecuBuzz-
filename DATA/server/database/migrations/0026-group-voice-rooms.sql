ALTER TABLE VoiceRooms ADD COLUMN group_id TEXT REFERENCES GroupExtensions(conversation_id) ON DELETE RESTRICT;

DROP INDEX voice_rooms_active_name;
CREATE UNIQUE INDEX voice_rooms_active_community_name ON VoiceRooms(name_key)
 WHERE deleted_at IS NULL AND group_id IS NULL;
CREATE UNIQUE INDEX voice_rooms_active_group_name ON VoiceRooms(group_id,name_key)
 WHERE deleted_at IS NULL AND group_id IS NOT NULL;
CREATE INDEX voice_rooms_group ON VoiceRooms(group_id,created_at,room_id)
 WHERE deleted_at IS NULL AND group_id IS NOT NULL;

CREATE TRIGGER voice_rooms_scope_insert BEFORE INSERT ON VoiceRooms
WHEN (NEW.group_id IS NULL AND substr(NEW.room_id,1,6)='groom-')
 OR (NEW.group_id IS NOT NULL AND (substr(NEW.room_id,1,6)<>'groom-' OR NEW.owner_id IS NULL))
BEGIN
 SELECT RAISE(ABORT,'voice_room_invalid_scope');
END;

CREATE TABLE GroupVoiceMediaGrants (
 room_id TEXT NOT NULL REFERENCES VoiceRooms(room_id) ON DELETE RESTRICT,
 participant_identity TEXT NOT NULL CHECK(length(participant_identity)=64),
 user_id TEXT NOT NULL REFERENCES Users(user_id) ON DELETE RESTRICT,
 session_id TEXT NOT NULL,
 retain_until_ms INTEGER NOT NULL,
 PRIMARY KEY(room_id,participant_identity)
);

CREATE TRIGGER voice_rooms_scope_immutable BEFORE UPDATE OF group_id ON VoiceRooms
WHEN NEW.group_id IS NOT OLD.group_id
BEGIN
 SELECT RAISE(ABORT,'voice_room_immutable_scope');
END;

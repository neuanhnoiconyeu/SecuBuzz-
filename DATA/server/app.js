const express=require('express');
const path=require('node:path');
const { loadAuthConfig }=require('./auth/config');
const { createAuthService }=require('./auth/service');
const { createAuthMiddleware }=require('./auth/middleware');
const { createAuthAdapters }=require('./auth/adapters');
const { createPasswordResetMailer }=require('./auth/email');
const { createAuthRouter }=require('./routes/auth');
const { requestAllowed }=require('./auth/security');
const { AuthError,sendError }=require('./auth/errors');
const { createSocialService }=require('./social/service');
const { createSocialRouters }=require('./routes/social');
const { createConversationService }=require('./conversations/service');
const { createGroupPreferences }=require('./conversations/groupPreferences');
const { createConversationRouter }=require('./routes/conversations');
const { createMessageService }=require('./messaging/service');
const { createGroupMessageService }=require('./messaging/group');
const { createMessageRouters }=require('./routes/messaging');
const { createPinService }=require('./messaging/pins');
const { createPinRouters }=require('./routes/pins');
const { createReactionService }=require('./messaging/reactions');
const { createReactionRouters }=require('./routes/reactions');
const { createKeyService }=require('./e2ee/service');
const { createKeyRouters }=require('./routes/keys');
const { createGroupService }=require('./groups/service');
const { createGroupKeyService }=require('./e2ee/groupService');
const { createGroupRouter }=require('./routes/groups');
const { createAttachmentRouters }=require('./routes/canonicalAttachments');
const { createAttachmentService }=require('./attachments/service');
const { createFilesystemProvider }=require('./attachments/storage/filesystem');
const { DISABLED_FEATURES }=require('./features/config');
const { createFeatureGate }=require('./features/gate');
const {createEncryptedAttachmentService}=require('./messaging/attachments');
const {createEncryptedAttachmentRouter}=require('./routes/attachments');
const {createVoiceRooms,createVoiceRoomRouter}=require('./voice/rooms');
const {createVoiceRoomChat,createVoiceRoomChatRouter}=require('./voice/chat');

function isPlainFeatureObject(value) {
    if (value===null || typeof value!=='object' || Array.isArray(value)) return false;
    const prototype=Object.getPrototypeOf(value);
    return prototype===Object.prototype || prototype===null;
}

/** Mounts the Phase 9B AI API with DATA's authoritative session/CSRF adapters and a durable store. */
function createDataAiHandler({db,adapters,dependencies}) {
    try {
        const { createAiHttpHandler, loadAiConfig, GeminiInputTokenCounter } = require('../../server/src/ai/index.ts');
        const { createSqliteAiUsageStore } = require('./ai/usageStore');
        const aiConfig = dependencies.aiConfig ?? loadAiConfig(process.env);
        const usageStore = dependencies.aiUsageStore ?? (aiConfig.enabled ? createSqliteAiUsageStore(db) : null);
        // Production integration: the countTokens adapter uses the same server-only key/fetch seam.
        const tokenCounter = dependencies.aiTokenCounter ?? (aiConfig.enabled && aiConfig.apiKeyConfigured
            ? new GeminiInputTokenCounter({ model: aiConfig.model, apiKey: aiConfig.geminiApiKey(), timeoutMs: aiConfig.timeoutMs,
                ...(dependencies.aiFetch ? { fetch: dependencies.aiFetch } : {}) })
            : undefined);
        return createAiHttpHandler({ config: aiConfig, sessionResolver: adapters.sessionResolver,
            csrfVerifier: adapters.csrfVerifier, ...(usageStore ? { usageStore } : {}),
            ...(tokenCounter ? { tokenCounter } : {}),
            ...(dependencies.aiFetch ? { fetch: dependencies.aiFetch } : {}),
            ...(dependencies.aiNow ? { now: dependencies.aiNow } : {}),
            ...(dependencies.aiLogger ? { logger: dependencies.aiLogger } : {}) });
    } catch {
        // Fixed message only: never print configuration values or secrets. Endpoints then fail closed.
        if (process.env.AI_REMOTE_ENABLED === 'true') console.error('AI configuration unavailable; AI endpoints stay disabled.');
        return null;
    }
}

function createApp({db,config=loadAuthConfig(),messageOptions={},features=DISABLED_FEATURES,...dependencies}) {
    if (!isPlainFeatureObject(features)) throw new TypeError('features must be a plain object.');
    const app=express();
    app.disable('x-powered-by');
    app.set('trust proxy',false); // Rate limits always use the direct peer, never forwarded user input.
    const passwordResetMailer=dependencies.passwordResetMailer || createPasswordResetMailer(config);
    const auth=createAuthService({db,config,...dependencies,passwordResetMailer});
    const middleware=createAuthMiddleware(auth);
    const adapters=createAuthAdapters(auth);
    app.use((req,res,next)=>{
        res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
            'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'});
        next();
    });
    app.get(['/', '/healthz'],(req,res)=>res.json({status:'ok'}));
    app.use('/api',(req,res,next)=>requestAllowed(req,config) ? next() : sendError(res,'FORBIDDEN',403));
    // Phase A (MVP completion): one authoritative owner for /api/ai, mounted before any body parser.
    // It reuses DATA's session resolver and CSRF verifier; a disabled or invalid configuration fails
    // closed (AI_DISABLED / AI_NOT_CONFIGURED) instead of exposing an unauthenticated path.
    const aiHandler=createDataAiHandler({db,adapters,dependencies});
    app.use('/api/ai',(req,res,next)=>{
        if(!aiHandler)return sendError(res,'FEATURE_UNAVAILABLE',503);
        Promise.resolve(aiHandler(req,res,next)).catch(next);
    });
    app.use('/api/auth',createAuthRouter(auth,middleware));
    // The combined DATA/realtime host installs the existing LiveKit handler here, before body parsing.
    // DATA still enforces its own Origin/transport/session/CSRF policy on every request.
    let directCallTokens=null;
    let voicePresenceHandler=null;
    app.all(['/api/calls/token','/api/voice/token'],middleware.requireAuth,(req,res,next)=>['GET','HEAD'].includes(req.method)?next():middleware.requireCsrf(req,res,next),(req,res,next)=>{
        if(!directCallTokens)return sendError(res,'FEATURE_UNAVAILABLE',503);
        Promise.resolve(directCallTokens(req,res)).then(handled=>{if(!handled&&!res.headersSent)sendError(res,'FEATURE_UNAVAILABLE',503);},next);
    });
    app.get('/api/voice/presence',middleware.requireAuth,(req,res,next)=>{
        if(!voicePresenceHandler)return res.json({status:'unavailable',rooms:{}});
        Promise.resolve(voicePresenceHandler(req,res)).then(handled=>{if(!handled&&!res.headersSent)res.json({status:'unavailable',rooms:{}});},next);
    });
    const voiceRoomsEnabled=dependencies.voiceRoomsEnabled ?? !config.production;
    const voiceRooms=createVoiceRooms({db,auth,groupRoomsEnabled:features?.groupApi===true&&voiceRoomsEnabled,
        legacyVoiceRoomsEnabled:dependencies.legacyVoiceRoomsEnabled!==false,...(dependencies.limiter?{limiter:dependencies.limiter}:{})});
    const voiceRoomChat=createVoiceRoomChat({db,auth,voiceRooms,...(dependencies.limiter?{limiter:dependencies.limiter}:{})});
    app.use('/api/voice/rooms',createVoiceRoomChatRouter(voiceRoomChat,middleware));
    app.use('/api/voice/rooms',createVoiceRoomRouter(voiceRooms,middleware));
    const social=createSocialService({db,auth,options:dependencies.socialOptions,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const socialRouters=createSocialRouters(social,middleware);
    app.use('/api/users',socialRouters.users);
    app.use('/api/friends',socialRouters.friends);
    app.use('/api/blocks',socialRouters.blocks);
    const conversations=createConversationService({db,auth,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const keys=createKeyService({db,auth,conversations,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const keyRouters=createKeyRouters(keys,middleware);
    app.use('/api/keys',keyRouters.devices);
    app.use('/api/conversations',keyRouters.conversations);
    // DB5-R16.2: mounted while every switch is off, so a disabled function answers 503 and not 404.
    const featureGate=createFeatureGate({
        groupApi:features?.groupApi===true,
        groupMessaging:features?.groupMessaging===true,
        attachmentApi:features?.attachmentApi===true,
        attachments:features?.attachments
    });
    const runtimeFeatures=Object.freeze({ ...features, attachmentApi:featureGate.enabled('attachmentApi') });
    const groups=createGroupService({db,auth,features:runtimeFeatures,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    // Group attachments reuse the same encrypted binary ledger; the group service is the
    // authorization boundary for both direct and group attachment writes and reads.
    const encryptedAttachments=createEncryptedAttachmentService({db,auth,conversations,groups,options:dependencies.attachmentOptions,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const messaging=createMessageService({recipientKeyVerifier:keys.verifier,...messageOptions,db,auth,conversations,attachments:encryptedAttachments,
        verifyKeysInTransaction:keys.verifyInTransaction,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const messageRouters=createMessageRouters(messaging,middleware);
    const pins=createPinService({db,auth,conversations,groups,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const pinRouters=createPinRouters(pins,middleware);
    app.use('/api/conversations',pinRouters.conversations);
    app.use('/api/messages',pinRouters.messages);
    const reactions=createReactionService({db,auth,conversations,groups,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    const reactionRouters=createReactionRouters(reactions,middleware);
    app.use('/api/conversations',reactionRouters.conversations);
    app.use('/api/messages',reactionRouters.messages);
    // Exact history routes precede the metadata router; every other path falls through.
    app.use('/api/conversations',messageRouters.history);
    const groupPreferences=createGroupPreferences({db,groups,repositories:conversations.repositories});
    app.use('/api/conversations',createConversationRouter(conversations,middleware,groupPreferences));
    app.use('/api/messages',messageRouters.lifecycle);
    const groupKeys=createGroupKeyService({db,auth,groups});
    // An explicit null in messageOptions is the test harness saying "no verifier"; it must not
    // silently receive the production verifier. Production supplies no messageOptions at all.
    const groupVerifier=Object.hasOwn(messageOptions,'groupRecipientKeyVerifier') ? messageOptions.groupRecipientKeyVerifier : groupKeys.verifier;
    const groupMessages=createGroupMessageService({db,auth,groups,attachments:encryptedAttachments,
        ...(groupVerifier ? {groupRecipientKeyVerifier:groupVerifier} : {}),
        ...(dependencies.limiter ? {limiter:dependencies.limiter} : {})});
    app.use('/api/groups',createGroupRouter({groups,groupMessages,groupKeys,features:groups.features},middleware));
    const canonicalEnabled=featureGate.enabled('attachmentApi');
    const attachmentStorage=dependencies.storage || (canonicalEnabled
        ? createFilesystemProvider({root:features.attachments.storageDir,repositoryRoot:path.resolve(__dirname,'../..')}) : null);
    const canonicalAttachments=canonicalEnabled ? createAttachmentService({db,auth,features:runtimeFeatures,
        storage:attachmentStorage,settings:features.attachments,...(dependencies.limiter ? {limiter:dependencies.limiter} : {})}) : null;
    const attachmentRouters=createAttachmentRouters(canonicalAttachments,middleware);
    // One authoritative owner per endpoint: the canonical DB-6B API takes over only when its
    // default-off switch is on; otherwise main's encrypted attachment API remains mounted.
    if (canonicalEnabled) {
        app.use('/api/attachments',attachmentRouters.attachments);
        app.use('/api/files',attachmentRouters.files);
    } else {
        app.use('/api/attachments',createEncryptedAttachmentRouter(encryptedAttachments,middleware));
    }
    // The legacy APIs have no object-level authorization. Do not expose them merely because
    // authentication now exists. DB-3/4/7 must replace/adapt them before mounting real data routes.
    app.use(['/api/messages','/api/logs'],middleware.requireAuth,(req,res,next)=>{
        if (['GET','HEAD'].includes(req.method)) return next();
        return middleware.requireCsrf(req,res,next);
    },(req,res)=>sendError(res,'FEATURE_UNAVAILABLE',503));
    app.use((req,res)=>sendError(res,'NOT_FOUND',404));
    app.use((error,req,res,next)=>{
        if (res.headersSent) { res.destroy(); return; }
        if (error instanceof AuthError) {
            if (error.retryAfterSeconds) res.set('Retry-After',String(error.retryAfterSeconds));
            return sendError(res,error.code,error.status,error.fields);
        }
        const mapped={DUPLICATE:['CONFLICT',409],CSRF:['CSRF_INVALID',403],CREDENTIALS:['INVALID_CREDENTIALS',401],
            BUSY:['SERVICE_UNAVAILABLE',503],SQLITE_BUSY:['SERVICE_UNAVAILABLE',503],SQLITE_BUSY_SNAPSHOT:['SERVICE_UNAVAILABLE',503],
            SQLITE_LOCKED:['SERVICE_UNAVAILABLE',503],CAPACITY:['RATE_LIMITED',429]};
        if (mapped[error.code]) return sendError(res,...mapped[error.code]);
        if (error.type==='entity.too.large') return sendError(res,'PAYLOAD_TOO_LARGE',413);
        if (['encoding.unsupported','charset.unsupported'].includes(error.type)) return sendError(res,'UNSUPPORTED_MEDIA_TYPE',415);
        if (error.type==='entity.parse.failed' || error.type==='request.aborted') return sendError(res,'VALIDATION_ERROR',400);
        // Never log raw errors, bodies, cookies, SQL, password hashes or session/CSRF material.
        return sendError(res,'INTERNAL_ERROR',500);
    });
    return {app,auth,social,conversations,keys,groupKeys,messaging,groups,groupMessages,
        attachments:canonicalEnabled ? canonicalAttachments : encryptedAttachments,
        encryptedAttachments,canonicalAttachments,
        features:groups.features,voiceRooms,voiceRoomChat,adapters,middleware,
        setDirectCallTokenHandler(handler){
            if(handler!==null&&typeof handler!=='function')throw new TypeError('Invalid direct call token handler');
            if(handler&&directCallTokens)throw new TypeError('Direct call token handler is already installed');
            directCallTokens=handler;
        },
        setVoicePresenceHandler(handler){
            if(handler!==null&&typeof handler!=='function')throw new TypeError('Invalid voice presence handler');
            if(handler&&voicePresenceHandler)throw new TypeError('Voice presence handler is already installed');
            voicePresenceHandler=handler;
        }};
}
module.exports={createApp};



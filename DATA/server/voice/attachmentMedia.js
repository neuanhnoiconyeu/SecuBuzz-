'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { AuthError } = require('../auth/errors');

const MB = 1024 * 1024;
const MAX_VOICE_BYTES = 20 * MB;
const MAX_VOICE_SECONDS = 300;
const MAX_MESSAGE_FILES = 5;
const MAX_MESSAGE_TOTAL_BYTES = 100 * MB;

const EXTENSION_RULES = Object.freeze({
    jpg: { type: 'image', mimeTypes: ['image/jpeg'], maxBytes: 5 * MB },
    jpeg: { type: 'image', mimeTypes: ['image/jpeg'], maxBytes: 5 * MB },
    png: { type: 'image', mimeTypes: ['image/png'], maxBytes: 5 * MB },
    gif: { type: 'image', mimeTypes: ['image/gif'], maxBytes: 5 * MB },
    webp: { type: 'image', mimeTypes: ['image/webp'], maxBytes: 5 * MB },
    avif: { type: 'image', mimeTypes: ['image/avif'], maxBytes: 5 * MB },
    bmp: { type: 'image', mimeTypes: ['image/bmp'], maxBytes: 5 * MB },
    svg: { type: 'image', mimeTypes: ['image/svg+xml'], maxBytes: 5 * MB },
    pdf: { type: 'file', mimeTypes: ['application/pdf'], maxBytes: 10 * MB },
    txt: { type: 'file', mimeTypes: ['text/plain'], maxBytes: 10 * MB },
    csv: { type: 'file', mimeTypes: ['text/csv'], maxBytes: 10 * MB },
    doc: { type: 'file', mimeTypes: ['application/msword'], maxBytes: 10 * MB },
    docx: { type: 'file', mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], maxBytes: 10 * MB },
    xls: { type: 'file', mimeTypes: ['application/vnd.ms-excel'], maxBytes: 10 * MB },
    xlsx: { type: 'file', mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], maxBytes: 10 * MB },
    ppt: { type: 'file', mimeTypes: ['application/vnd.ms-powerpoint'], maxBytes: 10 * MB },
    pptx: { type: 'file', mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'], maxBytes: 10 * MB },
    rtf: { type: 'file', mimeTypes: ['application/rtf', 'text/rtf'], maxBytes: 10 * MB },
    mp3: { type: 'audio', mimeTypes: ['audio/mpeg'], maxBytes: 20 * MB },
    wav: { type: 'audio', mimeTypes: ['audio/wav', 'audio/x-wav', 'audio/wave'], maxBytes: 20 * MB },
    ogg: { type: 'audio', mimeTypes: ['audio/ogg', 'application/ogg'], maxBytes: 20 * MB },
    m4a: { type: 'audio', mimeTypes: ['audio/mp4', 'audio/x-m4a'], maxBytes: 20 * MB },
    weba: { type: 'audio', mimeTypes: ['audio/webm'], maxBytes: 20 * MB },
    zip: { type: 'file', mimeTypes: ['application/zip', 'application/x-zip-compressed'], maxBytes: 25 * MB },
    rar: { type: 'file', mimeTypes: ['application/vnd.rar', 'application/x-rar-compressed'], maxBytes: 25 * MB },
    '7z': { type: 'file', mimeTypes: ['application/x-7z-compressed'], maxBytes: 25 * MB },
    mp4: { type: 'video', mimeTypes: ['video/mp4'], maxBytes: 50 * MB },
    m4v: { type: 'video', mimeTypes: ['video/x-m4v', 'video/mp4'], maxBytes: 50 * MB },
    mov: { type: 'video', mimeTypes: ['video/quicktime'], maxBytes: 50 * MB },
    webm: { type: 'video', mimeTypes: ['video/webm', 'audio/webm'], maxBytes: 50 * MB },
});

const VOICE_EXTENSIONS = new Set(['weba', 'webm', 'm4a', 'ogg', 'wav']);
const CONTROL_OR_BIDI = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u;

function fail(code, status, fields = []) {
    throw new AuthError(code, status, fields);
}

function decodeFilenameHeader(rawName, encoding) {
    if (typeof rawName !== 'string' || !rawName.length) fail('VALIDATION_ERROR', 400, ['fileName']);
    let name = rawName;
    if (encoding !== undefined) {
        if (String(encoding).toLowerCase() !== 'percent-utf8') fail('VALIDATION_ERROR', 400, ['fileName']);
        try {
            name = decodeURIComponent(rawName);
        } catch {
            fail('VALIDATION_ERROR', 400, ['fileName']);
        }
    }
    name = name.trim();
    if (!name || name.length > 180 || CONTROL_OR_BIDI.test(name) || /[/\\]/.test(name) || name.includes('..') || /[. ]$/.test(name)) {
        fail('VALIDATION_ERROR', 400, ['fileName']);
    }
    const dot = name.lastIndexOf('.');
    if (dot <= 0 || dot === name.length - 1) fail('VALIDATION_ERROR', 400, ['fileName']);
    const ext = name.slice(dot + 1).toLowerCase();
    if (!Object.hasOwn(EXTENSION_RULES, ext)) fail('UNSUPPORTED_MEDIA_TYPE', 415);
    return { name, ext };
}

function resolveAttachmentSpec(headers) {
    const { name, ext } = decodeFilenameHeader(headers['x-file-name'], headers['x-file-name-encoding']);
    const kindHeader = headers['x-attachment-kind'] === undefined ? 'file' : String(headers['x-attachment-kind']).trim().toLowerCase();
    if (kindHeader !== 'file' && kindHeader !== 'voice') fail('VALIDATION_ERROR', 400, ['kind']);
    const isVoice = kindHeader === 'voice';

    const contentType = String(headers['content-type'] || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const rule = EXTENSION_RULES[ext];
    if (contentType !== 'application/octet-stream' && !rule.mimeTypes.includes(contentType)) {
        fail('UNSUPPORTED_MEDIA_TYPE', 415);
    }

    let durationSeconds = null;
    if (isVoice) {
        if (!VOICE_EXTENSIONS.has(ext)) fail('UNSUPPORTED_MEDIA_TYPE', 415);
        const parsed = Number(headers['x-voice-duration']);
        if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_VOICE_SECONDS) {
            fail('VALIDATION_ERROR', 400, ['durationSeconds']);
        }
        durationSeconds = Math.max(0.001, Math.round(parsed * 1000) / 1000);
    } else if (headers['x-voice-duration'] !== undefined) {
        fail('VALIDATION_ERROR', 400, ['durationSeconds']);
    }

    let mediaKind = rule.type;
    let mimeType = rule.mimeTypes[0];
    let maxBytes = rule.maxBytes;
    if (isVoice) {
        mediaKind = 'voice';
        mimeType = ext === 'weba' || ext === 'webm' ? 'audio/webm' : rule.mimeTypes[0];
        maxBytes = MAX_VOICE_BYTES;
    } else if (ext === 'webm' && contentType === 'audio/webm') {
        mediaKind = 'audio';
        mimeType = 'audio/webm';
        maxBytes = 20 * MB;
    }

    return { name, ext, mediaKind, mimeType, maxBytes, durationSeconds };
}

function matchesSignature(ext, bytes, svgText) {
    const hex = bytes.subarray(0, 16).toString('hex');
    const ascii = bytes.toString('latin1');
    switch (ext) {
        case 'pdf': return ascii.startsWith('%PDF-');
        case 'jpg': case 'jpeg': return hex.startsWith('ffd8ff');
        case 'png': return hex.startsWith('89504e470d0a1a0a');
        case 'gif': return ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a');
        case 'webp': return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP';
        case 'avif': return ascii.slice(4, 8) === 'ftyp' && /avif|avis/.test(ascii.slice(8));
        case 'bmp': return ascii.startsWith('BM');
        case 'svg': {
            const text = typeof svgText === 'string' ? svgText : bytes.toString('utf8');
            return !/<!DOCTYPE|<!ENTITY/i.test(text) && /<svg(?:\s|>)/i.test(text);
        }
        case 'rtf': return ascii.startsWith('{\\rtf');
        case 'doc': case 'xls': case 'ppt': return hex.startsWith('d0cf11e0a1b11ae1');
        case 'docx': case 'xlsx': case 'pptx': case 'zip': return /^504b(?:0304|0506|0708)/.test(hex);
        case 'rar': return hex.startsWith('526172211a0700') || hex.startsWith('526172211a070100');
        case '7z': return hex.startsWith('377abcaf271c');
        case 'mp4': case 'm4v': case 'm4a': return ascii.slice(4, 8) === 'ftyp';
        case 'mov': return ['ftyp', 'moov', 'mdat', 'wide', 'free'].includes(ascii.slice(4, 8));
        case 'webm': case 'weba': return hex.startsWith('1a45dfa3');
        case 'wav': return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE';
        case 'ogg': return ascii.startsWith('OggS');
        case 'mp3': return ascii.startsWith('ID3') || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0);
        case 'txt': case 'csv': return !bytes.includes(0);
        default: return false;
    }
}

function createVoiceAttachmentStorage({ db, options = {} }) {
    let root = null;
    function ensureDir() {
        if (root) return root;
        const resolvedDb = db.name && db.name !== ':memory:' ? path.resolve(db.name) : null;
        const tmpRoot = path.resolve(os.tmpdir());
        const inTempDir = !resolvedDb || resolvedDb === tmpRoot || resolvedDb.startsWith(tmpRoot + path.sep);
        const base = options.directory
            || process.env.VOICE_CHAT_STORAGE_DIR
            || (!inTempDir && process.env.ATTACHMENT_STORAGE_DIR
                ? path.join(path.resolve(process.env.ATTACHMENT_STORAGE_DIR), 'voice-chat-attachments')
                : !inTempDir && resolvedDb
                    ? path.join(path.dirname(resolvedDb), 'voice-chat-attachments')
                    : path.join(tmpRoot, `secubuzz-voice-chat-${createHash('sha256').update(resolvedDb || String(process.pid)).digest('hex').slice(0, 12)}`));
        const resolved = path.resolve(base);
        fs.mkdirSync(resolved, { recursive: true, mode: 0o700 });
        root = resolved;
        return root;
    }

    function resolveKey(storageKey) {
        if (typeof storageKey !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[a-z0-9]{1,8}$/.test(storageKey)) {
            fail('NOT_FOUND', 404);
        }
        const dir = ensureDir();
        const target = path.resolve(dir, storageKey);
        if (path.dirname(target) !== dir) fail('NOT_FOUND', 404);
        return target;
    }

    async function storeRequestStream(request, spec) {
        const declared = Number(request.headers['content-length'] || 0);
        if (declared > spec.maxBytes) fail('PAYLOAD_TOO_LARGE', 413);
        const dir = ensureDir();
        const storageKey = `${randomUUID()}.${spec.ext}`;
        const tempPath = path.join(dir, `${storageKey}.part`);
        const finalPath = resolveKey(storageKey);

        let sizeBytes = 0;
        const hash = createHash('sha256');
        const captureLimit = spec.ext === 'svg' || spec.ext === 'txt' || spec.ext === 'csv' ? spec.maxBytes : 4096;
        const previewChunks = [];
        let captured = 0;

        const meter = new Transform({
            transform(chunk, _encoding, callback) {
                sizeBytes += chunk.length;
                if (sizeBytes > spec.maxBytes) {
                    return callback(new AuthError('PAYLOAD_TOO_LARGE', 413));
                }
                hash.update(chunk);
                if (captured < captureLimit) {
                    const take = Math.min(chunk.length, captureLimit - captured);
                    previewChunks.push(chunk.subarray(0, take));
                    captured += take;
                }
                callback(null, chunk);
            },
        });

        try {
            await pipeline(request, meter, fs.createWriteStream(tempPath, { flags: 'wx', mode: 0o600 }));
            if (sizeBytes === 0) fail('VALIDATION_ERROR', 400, ['file']);
            const sample = Buffer.concat(previewChunks, captured);
            const svgText = spec.ext === 'svg' ? sample.toString('utf8') : undefined;
            if (!matchesSignature(spec.ext, sample.subarray(0, Math.min(sample.length, 4096)), svgText)) {
                fail('VALIDATION_ERROR', 400, ['file']);
            }
            if ((spec.ext === 'txt' || spec.ext === 'csv') && sample.includes(0)) {
                fail('VALIDATION_ERROR', 400, ['file']);
            }
            fs.renameSync(tempPath, finalPath);
            return { storageKey, sizeBytes, sha256: hash.digest('hex'), filePath: finalPath };
        } catch (error) {
            try { fs.unlinkSync(tempPath); } catch {}
            try { fs.unlinkSync(finalPath); } catch {}
            throw error;
        }
    }

    function remove(storageKey) {
        if (!storageKey) return;
        try {
            fs.unlinkSync(resolveKey(storageKey));
        } catch {
            /* Best-effort removal for expired/discarded attachment bytes. */
        }
    }

    return {
        ensureDir,
        resolveKey,
        storeRequestStream,
        remove,
    };
}

function downloadHeaders(row) {
    const asciiFallback = row.original_name.replace(/[^\x20-\x7e]|["\\;]/g, '_') || 'attachment';
    const utf8Encoded = encodeURIComponent(row.original_name);
    return {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(row.byte_size),
        'Content-Disposition': `attachment; filename="${asciiFallback}"; filename*=UTF-8''${utf8Encoded}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox; frame-ancestors 'none'",
        'Referrer-Policy': 'no-referrer',
    };
}

module.exports = {
    MAX_MESSAGE_FILES,
    MAX_MESSAGE_TOTAL_BYTES,
    MAX_VOICE_BYTES,
    MAX_VOICE_SECONDS,
    resolveAttachmentSpec,
    matchesSignature,
    createVoiceAttachmentStorage,
    downloadHeaders,
};

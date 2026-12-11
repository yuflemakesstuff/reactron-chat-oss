import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from './supabase';
import XrossProfileBar from './components/XrossProfileBar';
import aungImg from './assets/aung.jpg';
import introAnim from './assets/video1.mp4';
import siemensBoldFont from './assets/Siemens_Sans_Bold.woff2';

const MAX_MSGS = 30;
const MAX_GIF_BYTES = 1.5 * 1024 * 1024;
const MAX_IMG_BYTES = 350 * 1024;
const MAX_VIDEO_BYTES = 5 * 1024 * 1024;
const MAX_COMPRESSOR_INPUT_BYTES = 1024 * 1024 * 1024;
const COMPRESSOR_URL = 'https://reactron-chat.vercel.app/ReactCompress.html';
const MEDIA_BUCKET = 'chat-media';
const HIDDEN_KEY = 'reactron_hidden_ids';
const NAME_KEY = 'reactron_username';
const STATUS_KEY = 'reactron_status';
const PFP_KEY = 'reactron_pfp';
const THEME_KEY = 'reactron_theme';
const SOUND_KEY = 'reactron_sound';
const NOTIFY_SOUND_SRC = '/notify.mp3';
const DELETE_ANIM_MS = 380;

const GIF_PRESETS = [
  { label: 'Wave', url: 'https://media.giphy.com/media/hvRJCLFzcasrR/giphy.gif' },
  { label: 'Fire', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { label: 'GG', url: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif' }
];

const dataUrlBytes = (b64) => Math.ceil(((b64.split(',')[1] || '').length * 3) / 4);
const fmtMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Could not read file.'));
    r.readAsDataURL(blob);
  });

async function prepareMovingGif(source) {
  let blob;
  let nameHint = '';

  if (source instanceof Blob) {
    blob = source;
    nameHint = source instanceof File ? source.name || '' : '';
  } else {
    nameHint = String(source || '');
    const res = await fetch(source);
    if (!res.ok) throw new Error('Could not fetch GIF.');
    blob = await res.blob();
  }

  const headerBytes = new Uint8Array(await blob.slice(0, 6).arrayBuffer());
  const magic = String.fromCharCode(...headerBytes);
  const isGifSignature = magic === 'GIF87a' || magic === 'GIF89a';
  const hasGifExt = nameHint.toLowerCase().includes('.gif');

  if (blob.type !== 'image/gif' && !hasGifExt && !isGifSignature) {
    throw new Error('Only GIF files are allowed here.');
  }
  if (blob.size > MAX_GIF_BYTES) {
    throw new Error('GIF must be 1.5 MB or smaller so it stays animated and light.');
  }
  return await blobToDataUrl(blob);
}

async function compressImageTo350KB(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  let scale = Math.min(1, 1080 / Math.max(bitmap.width || 1, bitmap.height || 1));
  while (scale >= 0.2) {
    canvas.width = Math.max(64, Math.round(bitmap.width * scale));
    canvas.height = Math.max(64, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/webp', 0.72);
    if (dataUrlBytes(out) <= MAX_IMG_BYTES) {
      bitmap.close?.();
      return out;
    }
    scale -= 0.15;
  }
  bitmap.close?.();
  throw new Error('Image is still over 350 KB after compression.');
}

async function validateVideoUnder5MB(file) {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video must be 5 MB or smaller.');
  }
}

async function uploadMediaFile(uid, folder, dataOrFile, ext, contentType) {
  const blob = dataOrFile instanceof Blob ? dataOrFile : await (await fetch(dataOrFile)).blob();
  const path = `${uid}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: contentType || blob.type || 'application/octet-stream',
    upsert: false
  });
  if (error) throw error;
  const { data: pub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return { url: pub.publicUrl, storage_path: path };
}

async function removeStoragePaths(paths) {
  const clean = (paths || []).filter(Boolean);
  if (!clean.length) return;
  await supabase.storage.from(MEDIA_BUCKET).remove(clean);
}

const STYLES = `
  @font-face {
    font-family: 'Siemens Sans';
    src: url('${siemensBoldFont}') format('woff2');
    font-weight: 400;
    font-style: normal;
  }
  @font-face {
    font-family: 'Siemens Sans';
    src: url('${siemensBoldFont}') format('woff2');
    font-weight: 700;
    font-style: normal;
  }
  * {
    box-sizing: border-box;
    font-family: 'Siemens Sans', sans-serif !important;
  }
  html, body, #root {
    margin: 0;
    height: 100dvh;
    overflow: hidden;
    background: #18181b;
    color: #f4f4f5;
    font-family: 'Siemens Sans', system-ui, -apple-system, sans-serif;
  }
  .pc-intro-screen { position: fixed; inset: 0; z-index: 90; background: #18181b; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .pc-intro-video { width: 100%; height: 100%; object-fit: cover; }
  .pc-notice-wrap { position: fixed; inset: 0; z-index: 85; background: rgba(0, 0, 0, 0.75); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 18px; }
  .pc-notice-card { width: 100%; max-width: 360px; background: #27272a; border: 1px solid #3f3f46; border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6); }
  .pc-notice-title { font-size: 17px; font-weight: 700; color: #f4f4f5; }
  .pc-notice-body { font-size: 14px; color: #d4d4d8; line-height: 1.45; }
  .pc-notice-btn { align-self: flex-end; background: #5865f2; color: #ffffff; border: 0; border-radius: 10px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .pc-limit-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
  .pc-limit-sec { background: #3f3f46; color: #f4f4f5; border: 0; border-radius: 10px; padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .pc-app {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    min-height: 0;
    overflow: hidden;
    background: #18181b;
  }
  .pc-header {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    background: #27272a;
    border-bottom: 1px solid #3f3f46;
    gap: 8px;
  }
  .pc-left { display: flex; align-items: center; gap: 10px; }
  .pc-avatar { width: 34px; height: 34px; border-radius: 8px; object-fit: cover; }
  .pc-title { font-weight: 700; font-size: 16px; }
  .pc-xross-strip {
    flex-shrink: 0;
    background: #202024;
    border-bottom: 1px solid #3f3f46;
    padding: 6px 12px;
  }
  .pc-xross-row {
    position: relative;
    display: flex;
    align-items: center;
    height: 56px;
    user-select: none;
  }
  .pc-xross-pfp-btn {
    position: relative;
    z-index: 2;
    width: 58px;
    height: 58px;
    border-radius: 999px;
    border: 2px solid #5865f2;
    background: #18181b;
    color: #ffffff;
    padding: 0;
    overflow: hidden;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
  }
  .pc-xross-pfp-img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .pc-xross-pfp-letter { font-size: 20px; font-weight: 700; }
  .pc-xross-pill {
    flex: 1;
    min-width: 0;
    margin-left: -16px;
    padding: 0 10px 0 24px;
    height: 46px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid #3f3f46;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .pc-xross-meta { min-width: 0; display: flex; flex-direction: column; }
  .pc-xross-name { font-size: 14px; font-weight: 700; color: #f4f4f5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pc-xross-status { font-size: 11px; color: #a1a1aa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px; }
  .pc-xross-gear-btn {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: #18181b;
    color: #e4e4e7;
    border: 1px solid #3f3f46;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }
  .pc-xross-modal-wrap {
    position: fixed;
    inset: 0;
    z-index: 80;
    background: rgba(0, 0, 0, 0.72);
    backdrop-filter: blur(5px);
    -webkit-backdrop-filter: blur(5px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .pc-xross-modal {
    width: 100%;
    max-width: 350px;
    background: #27272a;
    border: 1px solid #3f3f46;
    border-radius: 16px;
    padding: 18px;
    color: #f4f4f5;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.65);
  }
  .pc-xross-modal-title { font-size: 16px; font-weight: 700; margin-bottom: 14px; }
  .pc-xross-picker-row { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
  .pc-xross-preview {
    width: 58px;
    height: 58px;
    border-radius: 999px;
    background: #18181b;
    border: 1px solid #52525b;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: 20px;
    font-weight: 700;
  }
  .pc-xross-upload-btn { background: #5865f2; color: #ffffff; border: 0; border-radius: 10px; padding: 8px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .pc-xross-upload-btn:disabled { opacity: 0.55; cursor: default; }
  .pc-xross-hint { font-size: 11px; color: #a1a1aa; margin-top: 5px; }
  .pc-xross-label { display: block; font-size: 12px; color: #a1a1aa; margin-bottom: 4px; }
  .pc-xross-input {
    width: 100%;
    background: #18181b;
    color: #f4f4f5;
    border: 1px solid #3f3f46;
    border-radius: 10px;
    padding: 9px 11px;
    font-size: 14px;
    margin-bottom: 12px;
    outline: none;
  }
  .pc-xross-input:focus { border-color: #5865f2; }
  .pc-xross-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
  .pc-xross-cancel { background: #3f3f46; color: #f4f4f5; border: 0; border-radius: 10px; padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .pc-xross-save { background: #5865f2; color: #ffffff; border: 0; border-radius: 10px; padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .pc-err { background: #450a0a; color: #fecaca; padding: 6px 12px; font-size: 12px; }
  .pc-feed {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .pc-row { display: flex; flex-direction: column; max-width: 78%; }
  .pc-other { align-self: flex-start; align-items: flex-start; }
  .pc-me { align-self: flex-end; align-items: flex-end; }
  .pc-sender-row { display: inline-flex; align-items: center; gap: 5px; margin-bottom: 4px; padding: 0 4px; }
  .pc-me .pc-sender-row { flex-direction: row-reverse; }
  .pc-msg-pfp { width: 18px; height: 18px; border-radius: 999px; object-fit: cover; flex-shrink: 0; background: #18181b; border: 1px solid #3f3f46; }
  .pc-msg-pfp-fallback { width: 18px; height: 18px; border-radius: 999px; flex-shrink: 0; background: #5865f2; color: #ffffff; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
  .pc-sender { font-size: 12px; color: #a1a1aa; }
  .pc-bubble { padding: 10px 14px; border-radius: 16px; font-size: 15px; line-height: 1.35; word-break: break-word; cursor: pointer; transition: background-color 220ms ease, opacity 220ms ease, color 220ms ease; }
  .pc-other .pc-bubble { background: #27272a; color: #f4f4f5; }
  .pc-me .pc-bubble { background: #5865f2; color: #ffffff; }
  .pc-me .pc-bubble.is-sending { background: #3f3f46; color: #d4d4d8; opacity: 0.72; }
  @keyframes pcShakeSuck {
    0% { transform: translate3d(0, 0, 0) scale(1); opacity: 1; }
    18% { transform: translate3d(-5px, -2px, 0) scale(1.03); opacity: 0.96; }
    36% { transform: translate3d(5px, 2px, 0) scale(0.98); opacity: 0.9; }
    54% { transform: translate3d(-4px, 1px, 0) scale(0.84); opacity: 0.72; }
    76% { transform: translate3d(2px, -3px, 0) scale(0.45); opacity: 0.35; }
    100% { transform: translate3d(0, -6px, 0) scale(0.08); opacity: 0; }
  }
  @keyframes pcTearLeft {
    0% { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 1; }
    100% { transform: translate3d(-22px, -6px, 0) rotate(-14deg) scale(0.7); opacity: 0; }
  }
  @keyframes pcTearRight {
    0% { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 1; }
    100% { transform: translate3d(22px, 6px, 0) rotate(14deg) scale(0.7); opacity: 0; }
  }
  .pc-row.is-deleting .pc-bubble,
  .pc-row.is-deleting .pc-sender-row { animation: pcShakeSuck 380ms cubic-bezier(0.36, 0.07, 0.19, 0.97) forwards; pointer-events: none; }
  .pc-media-wrap { position: relative; display: inline-block; max-width: 220px; border-radius: 12px; overflow: hidden; }
  .pc-media-img, .pc-media-vid { max-width: 220px; width: 100%; border-radius: 12px; display: block; cursor: pointer; }
  .pc-row.is-deleting .pc-media-img.is-torn-src { opacity: 0; }
  .pc-tear-layer { position: absolute; inset: 0; pointer-events: none; }
  .pc-tear-half { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 12px; }
  .pc-tear-left { clip-path: inset(0 50% 0 0); animation: pcTearLeft 380ms ease-out forwards; }
  .pc-tear-right { clip-path: inset(0 0 0 50%); animation: pcTearRight 380ms ease-out forwards; }
  .pc-msg-menu { margin-top: 6px; display: flex; gap: 6px; flex-wrap: wrap; background: #27272a; border: 1px solid #3f3f46; border-radius: 10px; padding: 5px 6px; }
  .pc-menu-btn { background: #18181b; color: #f4f4f5; border: 1px solid #3f3f46; border-radius: 7px; padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
  .pc-menu-del { background: #450a0a; color: #fecaca; border-color: #991b1b; }
  .pc-picker { background: #27272a; border-top: 1px solid #3f3f46; padding: 10px 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .pc-gif-btn { background: #18181b; color: #f4f4f5; border: 1px solid #3f3f46; border-radius: 10px; padding: 6px 10px; font-size: 12px; cursor: pointer; }
  .pc-bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 10px;
    background: #27272a;
    border-top: 1px solid #3f3f46;
  }
  .pc-btn { background: transparent; color: #a1a1aa; border: 0; font-size: 15px; cursor: pointer; padding: 6px; }
  .pc-send { color: #5865f2; font-size: 18px; }
  .pc-input { flex: 1; min-width: 0; background: #18181b; color: #f4f4f5; border: 1px solid #3f3f46; border-radius: 999px; padding: 10px 12px; font-size: 14px; outline: none; }
  .pc-lightbox { position: fixed; inset: 0; z-index: 50; background: rgba(0, 0, 0, 0.78); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 20px; }
  .pc-back-btn { position: fixed; top: 14px; left: 14px; z-index: 60; background: #27272a; color: #f4f4f5; border: 1px solid #52525b; border-radius: 999px; padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .pc-lightbox-media { position: relative; z-index: 55; max-width: 92vw; max-height: 82vh; border-radius: 14px; object-fit: contain; box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65); }
  .pc-app[data-theme="light"] {
    background: #f4f4f5;
    color: #18181b;
  }
  .pc-app[data-theme="light"] .pc-header,
  .pc-app[data-theme="light"] .pc-bar,
  .pc-app[data-theme="light"] .pc-picker,
  .pc-app[data-theme="light"] .pc-msg-menu {
    background: #ffffff;
    border-color: #d4d4d8;
    color: #18181b;
  }
  .pc-app[data-theme="light"] .pc-xross-strip {
    background: #e4e4e7;
    border-bottom-color: #d4d4d8;
  }
  .pc-app[data-theme="light"] .pc-xross-pill {
    background: rgba(255, 255, 255, 0.85);
    border-color: #d4d4d8;
  }
  .pc-app[data-theme="light"] .pc-xross-name,
  .pc-app[data-theme="light"] .pc-other .pc-bubble,
  .pc-app[data-theme="light"] .pc-menu-btn,
  .pc-app[data-theme="light"] .pc-gif-btn {
    background: #ffffff;
    color: #18181b;
    border-color: #d4d4d8;
  }
  .pc-app[data-theme="light"] .pc-xross-status,
  .pc-app[data-theme="light"] .pc-sender {
    color: #52525b;
  }
  .pc-app[data-theme="light"] .pc-input {
    background: #f4f4f5;
    color: #18181b;
    border-color: #d4d4d8;
  }
  .pc-appear-card {
    width: 100%;
    max-width: 340px;
    background: #27272a;
    border: 1px solid #3f3f46;
    border-radius: 16px;
    padding: 18px;
    color: #f4f4f5;
    display: flex;
    flex-direction: column;
    gap: 10px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.65);
  }
  .pc-appear-title { font-size: 16px; font-weight: 700; margin-bottom: 4px; }
  .pc-appear-opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid #3f3f46;
    background: #18181b;
    color: #f4f4f5;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .pc-appear-opt.is-active {
    border-color: #5865f2;
    box-shadow: 0 0 0 1px #5865f2;
  }
`;

const readSavedName = () => {
  try {
    const saved = window.localStorage.getItem(NAME_KEY);
    return saved && saved.trim() ? saved.trim() : 'Guest';
  } catch { return 'Guest'; }
};

const readSavedStatus = () => {
  try {
    const saved = window.localStorage.getItem(STATUS_KEY);
    return saved && saved.trim() ? saved.trim() : 'Online';
  } catch { return 'Online'; }
};

const readSavedPfp = () => {
  try {
    return window.localStorage.getItem(PFP_KEY) || '';
  } catch { return ''; }
};

const readSavedTheme = () => {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch { return 'dark'; }
};

const readSavedSound = () => {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== 'off';
  } catch { return true; }
};

export default function App() {
  const [session, setSession] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [uid, setUid] = useState(null);
  const [name, setName] = useState(readSavedName);
  const [statusText, setStatusText] = useState(readSavedStatus);
  const [pfpUrl, setPfpUrl] = useState(readSavedPfp);
  const [theme, setTheme] = useState(readSavedTheme);
  const [soundEnabled, setSoundEnabled] = useState(readSavedSound);
  const [showAppearance, setShowAppearance] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [showGif, setShowGif] = useState(false);
  const [showNotice, setShowNotice] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [activeMedia, setActiveMedia] = useState(null);
  const [selectedMsgId, setSelectedMsgId] = useState(null);
  const [deletingIds, setDeletingIds] = useState([]);
  const [oversizePopup, setOversizePopup] = useState(null);
  const [hiddenIds, setHiddenIds] = useState(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(HIDDEN_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  });

  const feedRef = useRef(null);
  const bottomRef = useRef(null);
  const imgInputRef = useRef(null);
  const gifInputRef = useRef(null);
  const vidInputRef = useRef(null);
  const compressorWinRef = useRef(null);
  const deleteTimersRef = useRef(new Map());
  const notifyAudioRef = useRef(null);
  const seenMsgIdsRef = useRef(new Set());
  const msgsInitializedRef = useRef(false);

  const persistHidden = (next) => {
    setHiddenIds(next);
    try { window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(next)); } catch {}
  };

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const s = data?.session || null;
      setSession(s);
      setUid(s?.user?.id || null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!active) return;
      setSession(s || null);
      setUid(s?.user?.id || null);
    });
    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(THEME_KEY, theme); } catch {}
  }, [theme]);

  useEffect(() => {
    try { window.localStorage.setItem(SOUND_KEY, soundEnabled ? 'on' : 'off'); } catch {}
  }, [soundEnabled]);

  useEffect(() => {
    const audio = new Audio(NOTIFY_SOUND_SRC);
    audio.preload = 'auto';
    audio.volume = 0.8;
    notifyAudioRef.current = audio;

    const unlockAudio = () => {
      audio
        .play()
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
        })
        .catch(() => {});
    };

    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      audio.pause();
    };
  }, []);

  const playNotifySound = useCallback(() => {
    if (!soundEnabled) return;
    const audio = notifyAudioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }, [soundEnabled]);

    useEffect(() => {
    if (!showIntro) return;
    const t = setTimeout(() => setShowIntro(false), 3000);
    return () => clearTimeout(t);
  }, [showIntro]);

  const signInEmail = async (e) => {
    e.preventDefault();
    setErr('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword
        });
        if (error) throw error;
        if (!data?.session) {
          setAuthNotice('Check your email to confirm your account, then sign in.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword
        });
        if (error) throw error;
      }
    } catch (error) {
      setErr(error.message || 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const signInOAuth = async (provider) => {
    setErr('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.origin }
      });
      if (error) throw error;
    } catch (error) {
      setErr(error.message || `Could not sign in with ${provider}.`);
      setAuthLoading(false);
    }
  };

  const signInAnon = async () => {
    setErr('');
    setAuthNotice('');
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
    } catch (error) {
      setErr(error.message || 'Anonymous sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const signOutUser = async () => {
    setErr('');
    setAuthNotice('');
    await supabase.auth.signOut();
  };

  const trimOldMessages = async () => {
    const { data, error } = await supabase
      .from('messages')
      .select('id, storage_path')
      .order('created_at', { ascending: false });
    if (error || !data || data.length <= MAX_MSGS) return;
    const stale = data.slice(MAX_MSGS);
    const paths = stale.map((r) => r.storage_path).filter(Boolean);
    const ids = stale.map((r) => r.id);
    await supabase.from('messages').delete().in('id', ids);
    await removeStoragePaths(paths);
  };

  const loadMessages = useCallback(async () => {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(MAX_MSGS);
    if (error) {
      setErr(error.message);
      return;
    }
    const rows = data || [];
    setMsgs(rows);

    if (!msgsInitializedRef.current) {
      msgsInitializedRef.current = true;
      seenMsgIdsRef.current = new Set(rows.map((r) => r.id));
      return;
    }

    const currentUserId = uid || (await supabase.auth.getSession()).data?.session?.user?.id || null;
    const hasNewFromOthers = rows.some((r) => {
      if (!r?.id || seenMsgIdsRef.current.has(r.id)) return false;
      const senderId = r.sender_uid || r.sender_id || null;
      return currentUserId ? senderId !== currentUserId : true;
    });

    seenMsgIdsRef.current = new Set(rows.map((r) => r.id));
    if (hasNewFromOthers) playNotifySound();
  }, [uid, playNotifySound]);

  useEffect(() => {
    loadMessages();
    const channel = supabase
      .channel('reactron-msgs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
        loadMessages();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadMessages]);

    useEffect(() => {
    const el = feedRef.current;
    if (el) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
        bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      });
    }
  }, [msgs.length, deletingIds.length, showIntro]);

  useEffect(() => {
    const timers = deleteTimersRef.current;
    return () => { timers.forEach((t) => clearTimeout(t)); timers.clear(); };
  }, []);

  const sendRow = async (payload) => {
    setErr('');
    const senderName = (name || 'Guest').trim() || 'Guest';
    const currentUid = uid || (await supabase.auth.getSession()).data?.session?.user?.id || null;
    const tempId = `temp-${Date.now()}`;
    const optimistic = {
      id: tempId,
      sender_uid: currentUid,
      sender: senderName,
      sender_name: senderName,
      sender_pfp: pfpUrl || null,
      created_at: new Date().toISOString(),
      ...payload,
      _sending: true
    };
    setMsgs((prev) => [...prev, optimistic]);
    const row = {
      sender: senderName,
      sender_name: senderName,
      sender_pfp: pfpUrl || null,
      ...payload
    };
    if (currentUid) row.sender_uid = currentUid;
    const { data: inserted, error } = await supabase
      .from('messages')
      .insert(row)
      .select('id')
      .single();
    if (error) {
      setMsgs((prev) => prev.filter((m) => m.id !== tempId));
      setErr(error.message);
      return;
    }
    if (inserted?.id) {
      seenMsgIdsRef.current.add(inserted.id);
    }
    await trimOldMessages();
    await loadMessages();
  };

  const sendText = async (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setText('');
    await sendRow({ type: 'text', text: clean, media_url: null, storage_path: null });
  };

  const ingestImageFile = async (file) => {
    const compressedDataUrl = await compressImageTo350KB(file);
    const uploaded = await uploadMediaFile(uid || 'anon', 'images', compressedDataUrl, 'webp', 'image/webp');
    await sendRow({ type: 'image', text: '', media_url: uploaded.url, storage_path: uploaded.storage_path });
  };

  const ingestVideoFile = async (file) => {
    await validateVideoUnder5MB(file);
    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
    const uploaded = await uploadMediaFile(uid || 'anon', 'videos', file, ext, file.type || 'video/mp4');
    await sendRow({ type: 'video', text: '', media_url: uploaded.url, storage_path: uploaded.storage_path });
  };

  useEffect(() => {
    const onMessage = async (event) => {
      if (event.data?.type !== 'REACTRON_COMPRESSED_FILE' || !(event.data.file instanceof File)) return;
      const incoming = event.data.file;
      try {
        if (incoming.type.startsWith('video/')) await ingestVideoFile(incoming);
        else await ingestImageFile(incoming);
      } catch (err2) {
        setErr(err2.message || 'Could not upload compressed file.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [uid, name, pfpUrl]);

  const openCompressorForFile = (file) => {
    setOversizePopup(null);
    if (file.size > MAX_COMPRESSOR_INPUT_BYTES) {
      setErr('File is over the 1.00 GB compressor input limit.');
      return;
    }
    const targetUrl = new URL('./ReactCompress.html', window.location.href).href;
    const win = window.open(targetUrl, '_blank', 'noopener=no');
    compressorWinRef.current = win;
    setTimeout(() => {
      win?.postMessage({ type: 'REACTRON_OVERSIZE_FILE', file }, '*');
    }, 500);
  };

  const sendGifFromUrl = async (gifUrl) => {
    try {
      setShowGif(false);
      const dataUrl = await prepareMovingGif(gifUrl);
      const uploaded = await uploadMediaFile(uid || 'anon', 'gifs', dataUrl, 'gif', 'image/gif');
      await sendRow({ type: 'gif', text: '', media_url: uploaded.url, storage_path: uploaded.storage_path });
    } catch (e) { setErr(e.message || 'Could not send GIF.'); }
  };

  const onGifFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setShowGif(false);
      const dataUrl = await prepareMovingGif(file);
      const uploaded = await uploadMediaFile(uid || 'anon', 'gifs', dataUrl, 'gif', 'image/gif');
      await sendRow({ type: 'gif', text: '', media_url: uploaded.url, storage_path: uploaded.storage_path });
    } catch (err2) { setErr(err2.message || 'Could not read GIF.'); }
  };

    const onImageFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_VIDEO_BYTES) {
      setOversizePopup({
        file,
        kind: 'image',
        message: `${file.name} is ${fmtMB(file.size)}, which is over the 5.00 MB limit. Compress it (up to 1.00 GB input) or open the Vercel compressor?`
      });
      return;
    }
    try {
      await ingestImageFile(file);
    } catch (err2) { setErr(err2.message || 'Could not process image.'); }
  };

  const onVideoFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_VIDEO_BYTES) {
      setOversizePopup({
        file,
        kind: 'video',
        message: `${file.name} is ${fmtMB(file.size)}, which is over the 5.00 MB limit. Open the compressor or jump to ${COMPRESSOR_URL}?`
      });
      return;
    }
    try {
      await ingestVideoFile(file);
    } catch (err2) { setErr(err2.message || 'Could not process video.'); }
  };

  const runDeleteAnimation = (msg, finishAction) => {
    if (!msg || deletingIds.includes(msg.id)) return;
    setSelectedMsgId(null);
    setDeletingIds((prev) => [...prev, msg.id]);
    const existingTimer = deleteTimersRef.current.get(msg.id);
    if (existingTimer) clearTimeout(existingTimer);
    const timer = setTimeout(async () => {
      deleteTimersRef.current.delete(msg.id);
      await finishAction();
      setDeletingIds((prev) => prev.filter((id) => id !== msg.id));
    }, DELETE_ANIM_MS);
    deleteTimersRef.current.set(msg.id, timer);
  };

  const deleteForEveryone = (msg) => {
    if (!msg || String(msg.id).startsWith('temp-')) return;
    runDeleteAnimation(msg, async () => {
      setMsgs((prev) => prev.filter((m) => m.id !== msg.id));
      await removeStoragePaths([msg.storage_path]);
      const { error } = await supabase.from('messages').delete().eq('id', msg.id);
      if (error) { setErr(error.message); await loadMessages(); }
    });
  };

  const deleteForMe = (msg) => {
    if (!msg) return;
    runDeleteAnimation(msg, () => {
      if (!hiddenIds.includes(msg.id)) persistHidden([...hiddenIds, msg.id]);
    });
  };

  const visibleMsgs = msgs.filter((m) => !hiddenIds.includes(m.id) || deletingIds.includes(m.id));

  const renderMedia = (m) => {
    const isTornDeleting = deletingIds.includes(m.id) && (m.type === 'image' || m.type === 'gif');
    if (m.type === 'image' || m.type === 'gif') {
      return (
        <div className="pc-media-wrap">
          <img
            src={m.media_url}
            alt={m.type}
            className={`pc-media-img${isTornDeleting ? ' is-torn-src' : ''}`}
            onClick={() => { setSelectedMsgId(null); setActiveMedia({ type: m.type, url: m.media_url }); }}
          />
          {isTornDeleting && (
            <div className="pc-tear-layer" aria-hidden="true">
              <img src={m.media_url} alt="" className="pc-tear-half pc-tear-left" />
              <img src={m.media_url} alt="" className="pc-tear-half pc-tear-right" />
            </div>
          )}
        </div>
      );
    }
    if (m.type === 'video') {
      return (
        <div className="pc-media-wrap">
          <video
            src={m.media_url}
            className="pc-media-vid"
            controls
            playsInline
            preload="metadata"
            onClick={() => { setSelectedMsgId(null); setActiveMedia({ type: 'video', url: m.media_url }); }}
          />
        </div>
      );
    }
    return null;
  };

  return (
    <>
      <style>{STYLES}</style>
      {showIntro && (
        <div className="pc-intro-screen">
          <video className="pc-intro-video" src={introAnim} autoPlay muted playsInline onEnded={() => setShowIntro(false)} />
        </div>
      )}
      {activeMedia && (
        <div className="pc-lightbox" onClick={() => setActiveMedia(null)}>
          <button type="button" className="pc-back-btn" onClick={(e) => { e.stopPropagation(); setActiveMedia(null); }}>← Back</button>
          {activeMedia.type === 'video' ? (
            <video src={activeMedia.url} className="pc-lightbox-media" controls autoPlay playsInline onClick={(e) => e.stopPropagation()} />
          ) : (
            <img src={activeMedia.url} alt={activeMedia.type} className="pc-lightbox-media" onClick={(e) => e.stopPropagation()} />
          )}
        </div>
      )}

            {oversizePopup && (
        <div className="pc-notice-wrap" onClick={() => setOversizePopup(null)}>
          <div className="pc-notice-card" onClick={(e) => e.stopPropagation()}>
            <div className="pc-notice-title">File Over 5 MB Limit</div>
            <div className="pc-notice-body">{oversizePopup.message}</div>
            <div className="pc-limit-actions">
              <button type="button" className="pc-limit-sec" onClick={() => setOversizePopup(null)}>Cancel</button>
              <button type="button" className="pc-limit-sec" onClick={() => { window.open(COMPRESSOR_URL, '_blank', 'noopener=no'); setOversizePopup(null); }}>Vercel Compressor</button>
              <button type="button" className="pc-notice-btn" onClick={() => openCompressorForFile(oversizePopup.file)}>Compress File</button>
            </div>
          </div>
        </div>
      )}
      {showNotice && (
        <div className="pc-notice-wrap" onClick={() => setShowNotice(false)}>
          <div className="pc-notice-card" onClick={(e) => e.stopPropagation()}>
            <div className="pc-notice-title">Reactron Chat</div>
            <div className="pc-notice-body">GIFs &lt;= 1.5 mb, images &lt;= 350 KB, videos &lt;= 5 MB, last {MAX_MSGS} messages kept.</div>
            <button type="button" className="pc-notice-btn" onClick={() => setShowNotice(false)}>Got it</button>
          </div>
        </div>
      )}
      {showAppearance && (
        <div className="pc-notice-wrap" onClick={() => setShowAppearance(false)}>
          <div className="pc-appear-card" onClick={(e) => e.stopPropagation()}>
            <div className="pc-appear-title">Appearance</div>
            <button type="button" className={`pc-appear-opt${theme === 'dark' ? ' is-active' : ''}`} onClick={() => setTheme('dark')}>
              <span>🌙 Dark Mode</span><span>{theme === 'dark' ? '✓' : ''}</span>
            </button>
            <button type="button" className={`pc-appear-opt${theme === 'light' ? ' is-active' : ''}`} onClick={() => setTheme('light')}>
              <span>☀️ Light Mode</span><span>{theme === 'light' ? '✓' : ''}</span>
            </button>
            <button type="button" className="pc-notice-btn" onClick={() => setShowAppearance(false)}>Done</button>
          </div>
        </div>
      )}
      <div className="pc-app" data-theme={theme}>
        <header className="pc-header">
          <div className="pc-left">
            <img src={aungImg} alt="Reactron" className="pc-avatar" />
            <span className="pc-title">Reactron</span>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className="pc-gif-btn"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? 'Mute notification sound' : 'Unmute notification sound'}
            >
              {soundEnabled ? '🔊 Sound' : '🔇 Muted'}
            </button>
            {session && (
              <button type="button" className="pc-gif-btn" onClick={signOutUser}>Sign Out</button>
            )}
          </div>
        </header>
        {err && <div className="pc-err">{err}</div>}
        {authNotice && <div className="pc-err">{authNotice}</div>}
        {!session ? (
          <div className="pc-feed">
            <form className="pc-appear-card" onSubmit={signInEmail}>
              <div className="pc-appear-title">{authMode === 'signup' ? 'Create Account' : 'Sign In'}</div>
              <input className="pc-xross-input" type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email" required />
              <input className="pc-xross-input" type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password (6+ chars)" required />
              <button type="submit" className="pc-notice-btn" disabled={authLoading}>{authMode === 'signup' ? 'Sign Up' : 'Sign In with Email'}</button>
              <button type="button" className="pc-gif-btn" disabled={authLoading} onClick={() => setAuthMode((m) => (m === 'login' ? 'signup' : 'login'))}>
                {authMode === 'login' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
              </button>
              <button type="button" className="pc-gif-btn" disabled={authLoading} onClick={() => signInOAuth('google')}>Continue with Google</button>
              <button type="button" className="pc-gif-btn" disabled={authLoading} onClick={() => signInOAuth('discord')}>Continue with Discord</button>
              <button type="button" className="pc-gif-btn" disabled={authLoading} onClick={signInAnon}>Continue Anonymously</button>
            </form>
          </div>
        ) : (
          <>
            <div className="pc-xross-strip">
              <XrossProfileBar supabase={supabase} uid={uid} username={name} setUsername={setName} statusText={statusText} setStatusText={setStatusText} pfpUrl={pfpUrl} setPfpUrl={setPfpUrl} onOpenAppearance={() => setShowAppearance(true)} />
            </div>
            <main ref={feedRef} className="pc-feed">
              {visibleMsgs.map((m) => {
                const mine = uid && (m.sender_uid === uid || m.sender_id === uid);
                const isMenuOpen = selectedMsgId === m.id && !deletingIds.includes(m.id);
                const label = mine ? (m.sender_name || m.sender || name || 'Guest') : (m.sender_name || m.sender || 'Guest');
                const avatarSrc = mine ? (pfpUrl || m.sender_pfp || '') : (m.sender_pfp || '');
                return (
                  <div key={m.id} className={`pc-row ${mine ? 'pc-me' : 'pc-other'}${deletingIds.includes(m.id) ? ' is-deleting' : ''}`}>
                    <div className="pc-sender-row">
                      {avatarSrc ? <img src={avatarSrc} alt="" className="pc-msg-pfp" /> : <span className="pc-msg-pfp-fallback">{(label || 'G')[0].toUpperCase()}</span>}
                      <span className="pc-sender">{label}</span>
                    </div>
                    {m.type === 'text' ? (
                      <div className={`pc-bubble${m._sending ? ' is-sending' : ''}`} onClick={() => setSelectedMsgId((cur) => (cur === m.id ? null : m.id))}>{m.text}</div>
                    ) : (
                      <div onClick={() => setSelectedMsgId((cur) => (cur === m.id ? null : m.id))}>{renderMedia(m)}</div>
                    )}
                    {isMenuOpen && (
                      <div className="pc-msg-menu">
                        <button type="button" className="pc-menu-btn" onClick={() => deleteForMe(m)}>Delete for me</button>
                        {mine && !String(m.id).startsWith('temp-') && (
                          <button type="button" className="pc-menu-btn pc-menu-del" onClick={() => deleteForEveryone(m)}>Delete for everyone</button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </main>
            {showGif && (
              <div className="pc-picker">
                {GIF_PRESETS.map((g) => (<button key={g.label} type="button" className="pc-gif-btn" onClick={() => sendGifFromUrl(g.url)}>{g.label}</button>))}
                <button type="button" className="pc-gif-btn" onClick={() => gifInputRef.current?.click()}>GIF File</button>
              </div>
            )}
            <form className="pc-bar" onSubmit={sendText}>
              <button type="button" className="pc-btn" onClick={() => setShowNotice((v) => !v)}>ℹ️</button>
              <button type="button" className="pc-btn" onClick={() => setShowGif((v) => !v)}>GIF</button>
              <button type="button" className="pc-btn" onClick={() => imgInputRef.current?.click()}>🖼️</button>
              <button type="button" className="pc-btn" onClick={() => vidInputRef.current?.click()}>🎬</button>
              <input ref={gifInputRef} type="file" accept="image/gif,.gif" hidden onChange={onGifFile} />
              <input ref={imgInputRef} type="file" accept="image/*" hidden onChange={onImageFile} />
              <input ref={vidInputRef} type="file" accept="video/*" hidden onChange={onVideoFile} />
              <input className="pc-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Message Reactron..." />
              <button type="submit" className="pc-btn pc-send">➤</button>
            </form>
          </>
        )}
      </div>
    </>
  );
}

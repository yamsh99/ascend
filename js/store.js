// Saving to this device, and backup files.
import { newState, parseBackup } from './logic.js';

const KEY = 'ascend.state';

export function load(today) {
  const text = localStorage.getItem(KEY);
  if (text === null) return { state: newState(today) };
  try {
    return { state: parseBackup(text, today) };
  } catch {
    // Never throw data away: keep the unreadable copy before starting fresh.
    localStorage.setItem(`${KEY}.unreadable`, text);
    return { state: newState(today), damaged: true };
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function onOtherTabChange(callback) {
  addEventListener('storage', (e) => { if (e.key === KEY) callback(); });
}

// Opens the iPhone share sheet ("Save to Files"), or downloads where sharing is unavailable.
export async function exportBackup(state, today) {
  const file = new File([JSON.stringify(state, null, 2)], `ascend-backup-${today}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false; // closed the share sheet
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

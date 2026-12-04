'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_PROFILE_ID } = require('./local-profile-model');

const MAX_PERSISTED = 200;
const UPLOAD_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const KNOWN_TYPES = new Map([
  ['pdf', 'PDF'], ['doc', 'Document'], ['docx', 'Document'], ['txt', 'Document'],
  ['rtf', 'Document'], ['odt', 'Document'], ['csv', 'Spreadsheet'], ['xls', 'Spreadsheet'],
  ['xlsx', 'Spreadsheet'], ['ppt', 'Presentation'], ['pptx', 'Presentation'],
  ['png', 'Image'], ['jpg', 'Image'], ['jpeg', 'Image'], ['webp', 'Image'],
  ['gif', 'Image'], ['svg', 'Image'], ['heic', 'Image'],
  ['mp4', 'Video'], ['mov', 'Video'], ['webm', 'Video'], ['mkv', 'Video'],
  ['mp3', 'Audio'], ['wav', 'Audio'], ['flac', 'Audio'], ['m4a', 'Audio'],
  ['zip', 'Archive'], ['rar', 'Archive'], ['7z', 'Archive'], ['tar', 'Archive'],
  ['gz', 'Archive'], ['json', 'Data'], ['xml', 'Data'], ['sql', 'Data'],
]);

function fileType(filename = '') {
  const ext = String(filename).split('.').pop().toLowerCase();
  return KNOWN_TYPES.get(ext) || (ext.length >= 1 && ext.length <= 6 ? ext.toUpperCase() : 'Other');
}

function siteFromUrl(url = '') {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'unknown';
  }
}

function hourBucket(timestamp) {
  const date = new Date(Number(timestamp) || Date.now());
  return `${String(date.getHours()).padStart(2, '0')}:00`;
}

function uploadRecord(details, profileId = DEFAULT_PROFILE_ID) {
  const files = Array.isArray(details.uploadData)
    ? details.uploadData.filter((item) => item && item.file).map((item) => item.file)
    : [];
  const blobBytes = Array.isArray(details.uploadData)
    ? details.uploadData.reduce((total, item) => total + (item?.bytes?.length || 0), 0)
    : 0;
  if (!files.length && !blobBytes) return null;
  const filename = files.length ? path.basename(files[0]) : 'form-data.bin';
  const timestamp = Number(details.timestamp) || Date.now();
  return {
    id: `${details.id || 'req'}-${timestamp}`,
    requestId: details.id,
    filename,
    fileType: fileType(filename),
    site: siteFromUrl(details.url),
    method: String(details.method || 'POST').toUpperCase(),
    bytes: blobBytes,
    state: 'started',
    startedAt: timestamp,
    finishedAt: null,
    profileId,
    private: false,
  };
}

function createUploadsManager({ onChanged = () => {} } = {}) {
  const { JsonStore } = require('./store');
  let store = null;
  const ensureStore = () => (store ??= new JsonStore('uploads', { items: [] }, { scope: 'profile' }));

  function note(event, details, profileId) {
    if (!profileId || !details) return;
    if (event === 'onBeforeRequest') {
      const record = uploadRecord(details, profileId);
      if (!record) return;
      if (!UPLOAD_METHODS.has(record.method)) return;
      ensureStore().update((data) => {
        if (data.items.some((item) => item.requestId === record.requestId && item.profileId === profileId)) return;
        data.items.unshift(record);
        if (data.items.length > MAX_PERSISTED) data.items.length = MAX_PERSISTED;
      });
      for (const file of (Array.isArray(details.uploadData) ? details.uploadData : [])) {
        if (!file.file) continue;
        fs.promises.stat(file.file).then((stats) => {
          ensureStore().update((data) => {
            const entry = data.items.find((item) => item.requestId === record.requestId && item.profileId === profileId);
            if (entry && !entry.bytes) entry.bytes = stats.size;
          });
          onChanged();
        }).catch(() => {});
      }
      onChanged();
      return;
    }
    if (event !== 'onCompleted' && event !== 'onErrorOccurred') return;
    let changed = false;
    ensureStore().update((data) => {
      for (const item of data.items) {
        if (item.requestId !== details.id || item.profileId !== profileId || item.finishedAt) continue;
        item.state = event === 'onCompleted' ? 'completed' : 'failed';
        item.finishedAt = Number(details.timestamp) || Date.now();
        changed = true;
      }
    });
    if (changed) onChanged();
  }

  return {
    note,
    list() {
      return ensureStore().data.items;
    },
    clearFinished() {
      ensureStore().update((data) => {
        data.items = data.items.filter((item) => !item.finishedAt);
      });
      onChanged();
    },
    clearAll() {
      ensureStore().update((data) => { data.items = []; });
      onChanged();
    },
  };
}

module.exports = {
  createUploadsManager,
  uploadRecord,
  fileType,
  siteFromUrl,
  hourBucket,
  UPLOAD_METHODS,
};

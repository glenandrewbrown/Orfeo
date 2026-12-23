// ── The files a song can come in ─────────────────────────────────────────────
// Notes: what Orfeo can show and play note by note. Recordings: what the
// simple view can play back (the audio formats Chromium decodes; AIFF and WMA
// aren't among them, so they're turned away with a word instead of becoming a
// tile that stays silent). Shared by the main process and the page.
export const NOTES_EXT = /\.(mid|midi|kar|musicxml|xml|mxl|gp|gp3|gp4|gp5|gpx|cap)$/i
export const AUDIO_EXT = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus)$/i
/** A video: added as its sound, never kept in the Library itself */
export const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv)$/i
export const SONG_EXT = new RegExp(`${NOTES_EXT.source}|${AUDIO_EXT.source}`, 'i')

/** The same, for the file window */
export const AUDIO_TYPES = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus']
export const NOTES_TYPES = ['mid', 'midi', 'kar', 'musicxml', 'xml', 'mxl', 'gp', 'gp3', 'gp4', 'gp5', 'gpx', 'cap']

export const VIDEO_TYPES = ['mp4', 'm4v', 'mov', 'webm', 'mkv']

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
}
export const audioMime = (name: string): string => MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'audio/mpeg'

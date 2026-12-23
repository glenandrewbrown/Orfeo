// The one place Vite's worker syntax may appear for the recording's player
// (as practice/handPrescanWorkerCtor.ts): recording.ts stays plain TypeScript.
import url from './recording.worklet?worker&url'

export default url

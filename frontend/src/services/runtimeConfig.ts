// Settings read when the app runs. The packaged exe serves /config.js from its settings.json;
// in development the values come from .env.local.
const runtime = (window as unknown as { ROSEGUARD_CONFIG?: { groqKey?: string } }).ROSEGUARD_CONFIG ?? {}

export const GROQ_KEY: string = runtime.groqKey || import.meta.env.VITE_GROQ_KEY || ''

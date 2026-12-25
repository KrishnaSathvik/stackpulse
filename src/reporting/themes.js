// Colours and fonts of the seven themes, shared by the report and the yearly recap.
const themes = {
  dark:    { bg:'#0A0A0B', surface:'#111113', surfaceAlt:'#18181B', border:'#27272A', borderAccent:'#3F3F46', text:'#FAFAFA', textMuted:'#A1A1AA', textDim:'#52525B', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'radial-gradient(ellipse 80% 60% at 70% 0%, rgba(251,191,36,0.06) 0%, transparent 60%)', accent:'#F59E0B', onAccent:'#111113' },
  light:   { bg:'#F4F4F0', surface:'#FFFFFF', surfaceAlt:'#F9F9F7', border:'#E4E4E0', borderAccent:'#D4D4CE', text:'#111111', textMuted:'#6B7280', textDim:'#D1D5DB', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'none', accent:'#2563EB', onAccent:'#FFFFFF' },
  cosmic:  { bg:'#030B1A', surface:'#080F1E', surfaceAlt:'#0D1628', border:'#162236', borderAccent:'#1E3252', text:'#D9ECFF', textMuted:'#6B9DC0', textDim:'#1E3252', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'radial-gradient(ellipse 70% 50% at 80% 20%, rgba(56,110,200,0.15) 0%, transparent 60%)', accent:'#60A5FA', onAccent:'#030B1A' },
  forge:   { bg:'#0D0800', surface:'#160E03', surfaceAlt:'#1E1407', border:'#2E1E08', borderAccent:'#4A3010', text:'#FEF3C7', textMuted:'#B07840', textDim:'#3D2810', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'radial-gradient(ellipse 60% 40% at 90% 10%, rgba(245,130,0,0.12) 0%, transparent 60%)', accent:'#F97316', onAccent:'#160E03' },
  arctic:  { bg:'#EEF5FF', surface:'#FFFFFF', surfaceAlt:'#E4EFFF', border:'#BDD5F5', borderAccent:'#9AC0EE', text:'#0A1F38', textMuted:'#3E6E9E', textDim:'#BDD5F5', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'radial-gradient(ellipse 60% 50% at 20% 80%, rgba(0,100,220,0.07) 0%, transparent 60%)', accent:'#2563EB', onAccent:'#FFFFFF' },
  verdant: { bg:'#040D07', surface:'#081209', surfaceAlt:'#0C1A0E', border:'#152B18', borderAccent:'#204025', text:'#DCFCE7', textMuted:'#5A9A68', textDim:'#204025', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'radial-gradient(ellipse 65% 45% at 75% 25%, rgba(30,180,60,0.10) 0%, transparent 60%)', accent:'#22C55E', onAccent:'#040D07' },
  neon:    { bg:'#0D0118', surface:'#130120', surfaceAlt:'#18022A', border:'#2D0550', borderAccent:'#4A0880', text:'#FFE0FF', textMuted:'#C080D0', textDim:'#3A0660', font:"'JetBrains Mono', monospace", displayFont:"'Space Grotesk', sans-serif", glow:'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(220,60,255,0.15) 0%, transparent 60%)', accent:'#E879F9', onAccent:'#130120' },
};

export const themeStyle = (name) => themes[name] || themes.dark;

// The recap is made to be shared, so its default look is quieter than the report's: black,
// white and blue, with a green cell for each active day. `days`: four shades, least to most.
const GREEN_ON_DARK = ['#14532D', '#15803D', '#22C55E', '#4ADE80'];
const GREEN_ON_LIGHT = ['#BBF7D0', '#4ADE80', '#16A34A', '#166534'];
const recapLooks = {
  dark:    { bg:'#000000', surface:'#0A0A0A', surfaceAlt:'#141414', border:'#262626', borderAccent:'#3A3A3A', text:'#FFFFFF', textMuted:'#A3A3A3',
    accent:'#3B82F6', button:'#2563EB', onAccent:'#FFFFFF', headline:'#FFFFFF', label:'#60A5FA', days:GREEN_ON_DARK },
  light:   { bg:'#F5F5F5', surface:'#FFFFFF', surfaceAlt:'#FAFAFA', border:'#E5E5E5', borderAccent:'#D4D4D4', text:'#0A0A0A', textMuted:'#636363',
    headline:'#0A0A0A', days:GREEN_ON_LIGHT },
  cosmic:  { days:GREEN_ON_DARK },
  arctic:  { days:GREEN_ON_LIGHT },
  verdant: { days:GREEN_ON_DARK },
  forge:   { days:['#5C2D0C', '#9A4510', '#D9620F', '#FB923C'] },
  neon:    { days:['#5B1A6E', '#8E2FA8', '#C74FE0', '#F0ABFC'] },
};
export function recapStyle(name) {
  const c = { ...themeStyle(name), ...(recapLooks[name] || recapLooks.dark) };
  return { headline: c.accent, label: c.accent, button: c.accent, ...c };
}

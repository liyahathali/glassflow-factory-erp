export const nf = new Intl.NumberFormat("en-IN");
export const fmtNum = (n: number) => nf.format(Math.round(n));
export const fmtPct = (n: number, dp = 1) => `${n.toFixed(dp)}%`;
export function fmtCompact(n: number) {
  if (Math.abs(n) >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (Math.abs(n) >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(Math.round(n));
}
export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

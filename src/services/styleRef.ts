/** Style reference for Create (text to image): the pictures are given to an editing-capable model as references and the
 *  prompt tells it to take only their look, not their content. This is prompt wording on top of the existing edit path
 *  (FLUX.2 [klein], Qwen-Image Edit); it is not an IP-Adapter and how closely a model follows it varies. Pure. */
export const STYLE_MAX = 3;
const names = (n: number) => (n === 1 ? 'image 1' : n === 2 ? 'image 1 and image 2' : Array.from({ length: n }, (_, i) => `image ${i + 1}`).slice(0, n - 1).join(', ') + ` and image ${n}`);
export function styleRefPrompt(prompt: string, count: number): string {
  const p = prompt.trim();
  if (count < 1) return p;
  const n = Math.min(count, STYLE_MAX);
  return `Create a brand-new picture of the following, painted in the visual style of ${names(n)}: same colour palette, lighting, texture, level of detail and rendering technique. Do not copy the subject, people, objects or composition of ${n === 1 ? 'that picture' : 'those pictures'}. New picture: ${p}`;
}

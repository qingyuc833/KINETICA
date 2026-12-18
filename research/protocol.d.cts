export const protocol: 'kinetica/r0/1';
export const prompts: Record<'mirror' | 'control', string[]>;
export type Status = 'correct' | 'wrong' | 'missing' | 'invalid';
export type Score = Record<Status | 'total', number> & { results: Record<string, Status> };
export function validate(manifest: unknown): { token: string; direction: 'left' | 'right' }[];
export function score(manifest: unknown, answers: unknown): Score;

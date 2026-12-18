export const TAG_COLORS = ['slate', 'blue', 'emerald', 'amber', 'rose', 'violet'] as const;

export type TagColor = (typeof TAG_COLORS)[number];

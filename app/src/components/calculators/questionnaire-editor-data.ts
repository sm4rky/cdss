import type { QuestionType } from '@/schemas/calculator-management.schema';

export type Option = {
  key: string;
  id?: string;
  label: string;
  position: number;
};
export type Question = {
  key: string;
  id?: string;
  prompt: string;
  type: QuestionType;
  position: number;
  options: Option[];
};
export const hasOptions = (type: QuestionType) =>
  type === 'SINGLE_SELECT' || type === 'MULTI_SELECT';
export const newOption = (): Option => ({
  key: crypto.randomUUID(),
  label: '',
  position: 1,
});

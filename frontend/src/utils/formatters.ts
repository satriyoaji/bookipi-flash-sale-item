import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export interface TimeParts {
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
}

export function diffToParts(targetIso: string, fromMs: number): TimeParts {
  const totalMs = Math.max(0, new Date(targetIso).getTime() - fromMs);
  const totalSeconds = Math.floor(totalMs / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalMs,
  };
}

export function pad2(n: number): string {
  return n.toString().padStart(2, '0');
}

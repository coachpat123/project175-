// Minimal React type declarations.
// The build workspace had no network access, so @types/react could not be installed.
// Replace this file by running `npm i -D @types/react @types/react-dom` when online.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare module 'react' {
  type SetState<T> = (v: T | ((prev: T) => T)) => void;
  export function useState<T>(init: T | (() => T)): [T, SetState<T>];
  export function useEffect(fn: () => void | (() => void), deps?: unknown[]): void;
  export function useLayoutEffect(fn: () => void | (() => void), deps?: unknown[]): void;
  export function useMemo<T>(fn: () => T, deps: unknown[]): T;
  export function useCallback<T extends (...a: any[]) => any>(fn: T, deps: unknown[]): T;
  export function useRef<T>(init: T): { current: T };
  export interface Context<T> { Provider: any; _t?: T }
  export function createContext<T>(v: T): Context<T>;
  export function useContext<T>(c: Context<T>): T;
  export type ReactNode = any;
  export const Fragment: any;
  export const StrictMode: any;
  export type ChangeEvent<T = any> = { target: T & { value: string; checked: boolean; files: FileList | null } };
  export type FormEvent = { preventDefault(): void };
  export type KeyboardEvent = { key: string; preventDefault(): void };
}
declare module 'react-dom/client' {
  export function createRoot(el: Element, opts?: any): { render(n: any): void };
}
declare module 'react/jsx-runtime' {
  export const jsx: any; export const jsxs: any; export const Fragment: any;
}
declare namespace JSX {
  type Element = any;
  interface IntrinsicAttributes { key?: string | number }
  interface IntrinsicElements { [name: string]: any }
}
declare module '*.css';

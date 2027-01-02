import type { CSSProperties } from "react";

/** CSS variables as a style, for components on the server as well */
export const withVars = (vars: Record<`--${string}`, string | number>) => vars as CSSProperties;

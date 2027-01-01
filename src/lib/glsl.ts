// Shader source that more than one shader uses. No imports.

/** A number from 0 to 1 for a point, the same every time. */
export const HASH = "float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }";

/* jsx-inject — the JSX factory for every file in bundle-b.js and bundle-d.js (package.json build:b, build:d).
   The build (tools/esbuild-lent.mjs) imports these bindings into every file that uses them, and
   --jsx-factory / --jsx-fragment point JSX at them, so each element compiles to one short
   minified name instead of "React.createElement" (19 characters, some 4,300 elements:
   about 79 KB of bundle-d). An element does exactly what it did before: it IS
   React's createElement, read once in each bundle. React is a global before either runs
   (index.html, bundle-a). The names are deliberately ones no source file uses, so no local
   variable can shadow the factory (a JSX tag inside `const h = ...` would call it).
   Only the build reads this file: vitest compiles JSX with its own React.createElement.
   The hooks the same way (2026-12-24): "React.useState" and its like stood in the bundle some 1,700 times, and the build
   (tools/esbuild-lent.mjs SHORT) reads each as the name it has here: 20 KB. Taken out of React in one go, because the
   build would read a "React.useState" in this file as that name too. In bundle-b since 2026-12-27, and with them the names of
   Array, Math and Object both bundles ask for most. */
export const {
  createElement: __jsx, Fragment: __jsxFrag, useState: __useState, useRef: __useRef, useEffect: __useEffect, useCallback: __useCallback, useMemo: __useMemo,
  useLayoutEffect: __useLayoutEffect, useSyncExternalStore: __useSyncExternalStore, useContext: __useContext, useId: __useId,
} = React;
export const { isArray: __isArray } = Array;
export const { max: __max, min: __min, round: __round, floor: __floor, abs: __abs } = Math;
export const { keys: __keys, assign: __assign } = Object;

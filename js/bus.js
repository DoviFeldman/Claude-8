// Tiny pub/sub event bus shared by all modules.
const handlers = {};

export function on(event, fn) {
  (handlers[event] ||= []).push(fn);
}

export function emit(event, detail) {
  for (const fn of handlers[event] || []) fn(detail);
}

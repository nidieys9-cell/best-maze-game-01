// Keyboard and mouse input for Lantern Labyrinth.
// WASD/arrows move, Shift runs, P/Esc pauses, R restarts, M mutes, Enter confirms.
// The mouse hovers and clicks buttons, and clicking a corridor walks you there.

import { VIEW } from "./game.js";

const KEYMAP = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ShiftLeft: "shift", ShiftRight: "shift",
};

export function createInput(canvas, handlers) {
  const input = { keys: new Set(), mouse: { x: -1, y: -1 } };

  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
      y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
    };
  };

  window.addEventListener("keydown", (event) => {
    const mapped = KEYMAP[event.code];
    if (mapped) {
      input.keys.add(mapped);
      event.preventDefault();
    }
    if (event.repeat) return;
    if (event.code === "KeyP" || event.code === "Escape") handlers.onPauseToggle();
    else if (event.code === "KeyR") handlers.onRestart();
    else if (event.code === "KeyM") handlers.onMute();
    else if (event.code === "Enter" || event.code === "Space") handlers.onConfirm();
    else if (/^Digit[1-5]$/.test(event.code)) handlers.onLevelKey(Number(event.code.slice(5)) - 1);
  });
  window.addEventListener("keyup", (event) => {
    const mapped = KEYMAP[event.code];
    if (mapped) input.keys.delete(mapped);
  });
  window.addEventListener("blur", () => input.keys.clear());

  canvas.addEventListener("mousemove", (event) => {
    input.mouse = toCanvas(event);
    handlers.onHover(input.mouse);
  });
  canvas.addEventListener("click", (event) => {
    handlers.onClick(toCanvas(event));
  });
  canvas.addEventListener("touchstart", (event) => {
    const touch = event.changedTouches[0];
    if (touch) handlers.onClick(toCanvas(touch));
    event.preventDefault();
  }, { passive: false });

  return input;
}

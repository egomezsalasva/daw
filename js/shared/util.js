export function formatSeconds(total) {
  const seconds = Math.max(0, Math.floor(total));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (minutes === 0) {
    return `${remainder}s`;
  }
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function pinchDistance(touches) {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );
}

export function isTypingTarget(target) {
  if (target.isContentEditable || target.tagName === "TEXTAREA") {
    return true;
  }
  if (target.tagName !== "INPUT") {
    return false;
  }
  const type = (target.type || "text").toLowerCase();
  return type !== "range" && type !== "button" && type !== "checkbox";
}

import { useEffect, useRef } from "react";
import { Link } from "react-router";
import styles from "./ReferenceCards.module.css";

// Only animate text that exceeds the title's available width.
export default function ScrollingTitle({ to, title, enabled }) {
  const linkRef = useRef(null);
  const textRef = useRef(null);
  const animationRef = useRef(null);

  function stop() {
    animationRef.current?.cancel();
    animationRef.current = null;
  }

  function start() {
    stop();
    if (!enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const link = linkRef.current;
    const text = textRef.current;
    if (!link || !text) return;
    const distance = Math.ceil(text.getBoundingClientRect().width - link.clientWidth);
    if (distance <= 1) return;

    const travelMs = Math.max(3500, distance / 18 * 1000);
    const totalMs = travelMs + 5000;
    const endOffset = travelMs / totalMs;
    const transform = `translateX(-${distance}px)`;
    animationRef.current = text.animate([
      { transform: "translateX(0)", offset: 0 },
      { transform, offset: endOffset, easing: "steps(1, end)" },
      { transform: "translateX(0)", offset: 1 },
    ], { duration: totalMs, iterations: Infinity, easing: "linear" });
  }

  useEffect(() => () => animationRef.current?.cancel(), []);

  if (!enabled) return <Link to={to}>{title}</Link>;

  return (
    <Link to={to} ref={linkRef} onMouseEnter={start} onMouseLeave={stop}
      onFocus={start} onBlur={stop} aria-label={title}>
      <span ref={textRef} className={styles.titleText}>{title}</span>
    </Link>
  );
}

import { useEffect, useRef } from "react";
import ReferenceCards from "./ReferenceCards.jsx";
import styles from "./CatalogCarousel.module.css";

import { edgeScrollVelocity } from "./carouselMotion.js";

export default function CatalogCarousel({ items, label, children }) {
  const viewportRef = useRef(null);
  const velocityRef = useRef(0);
  const frameRef = useRef(0);
  const lastRef = useRef(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    return () => {
      velocityRef.current = 0;
      cancelAnimationFrame(frameRef.current);
      lastRef.current = 0;
      if (viewport) viewport.scrollLeft = 0;
    };
  }, [items]);

  function stop() {
    velocityRef.current = 0;
    cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    lastRef.current = 0;
  }

  function tick(timestamp) {
    const viewport = viewportRef.current;
    if (!viewport || velocityRef.current === 0) {
      stop();
      return;
    }
    const elapsed = lastRef.current
      ? Math.min((timestamp - lastRef.current) / 1000, 0.05)
      : 0;
    lastRef.current = timestamp;
    const maximum = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const next = Math.max(
      0,
      Math.min(maximum, viewport.scrollLeft + velocityRef.current * elapsed),
    );
    viewport.scrollLeft = next;
    if (
      (next <= 0 && velocityRef.current < 0) ||
      (next >= maximum && velocityRef.current > 0)
    ) {
      stop();
      return;
    }
    frameRef.current = requestAnimationFrame(tick);
  }

  function move(event) {
    if (event.pointerType !== "mouse") {
      stop();
      return;
    }
    const viewport = viewportRef.current;
    if (!viewport || viewport.scrollWidth <= viewport.clientWidth + 1) {
      stop();
      return;
    }
    const rect = viewport.getBoundingClientRect();
    velocityRef.current =
      edgeScrollVelocity(event.clientX - rect.left, rect.width) * 0.45;
    if (!velocityRef.current) {
      stop();
    } else if (!frameRef.current) {
      frameRef.current = requestAnimationFrame(tick);
    }
  }

  function step(direction) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    stop();
    viewport.scrollBy({
      left: direction * viewport.clientWidth * 0.85,
      behavior: "smooth",
    });
  }

  return (
    <div className={styles.root}>
      <div
        className={styles.viewport}
        ref={viewportRef}
        aria-label={label}
        onPointerMove={move}
        onPointerLeave={stop}
        onPointerCancel={stop}
      >
        {children ?? <ReferenceCards items={items} libraryStyle carousel />}
      </div>
      {items.length > (children ? 1 : 3) && (
        <div className={styles.controls}>
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label={label + " 이전 카드"}
          >
            ←
          </button>

          <button
            type="button"
            onClick={() => step(1)}
            aria-label={label + " 다음 카드"}
          >
            →
          </button>
        </div>
      )}
    </div>
  );
}

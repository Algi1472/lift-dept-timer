import type { ReactNode } from 'react';
import type { Rotation } from '../lib/types';

/**
 * Portrait TVs are fed a landscape (16:9) picture, so the content is laid out as a portrait
 * box (width = window height, height = window width) and turned 90 degrees to fill the window.
 */
export function TvFrame({ rotation, children }: { rotation: Rotation; children: ReactNode }) {
  const style: React.CSSProperties =
    rotation === 'none'
      ? { position: 'fixed', inset: 0 }
      : {
          position: 'fixed',
          top: '50%',
          left: '50%',
          width: '100vh',
          height: '100vw',
          transform: 'translate(-50%, -50%) rotate(' + (rotation === 'cw' ? 90 : -90) + 'deg)',
        };
  return (
    <div data-testid="tv-frame" data-rotation={rotation} className="z-50 bg-white" style={style}>
      {children}
    </div>
  );
}

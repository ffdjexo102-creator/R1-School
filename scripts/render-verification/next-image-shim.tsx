// Stand-in for `next/image` inside the offline harness page. The Next image
// loader needs the Next runtime; the rendered geometry and the asset-load
// signals inspection reads (`complete`, `naturalWidth`) come from `<img>`.
import React from 'react';

export default function Image(props: {
  src?: string;
  alt?: string;
  width?: number;
  height?: number;
  style?: React.CSSProperties;
  draggable?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- stands in for next/image offline; measured by the harness
    <img
      src={typeof props.src === 'string' ? props.src : ''}
      alt={props.alt ?? ''}
      width={props.width}
      height={props.height}
      style={props.style}
      draggable={props.draggable}
    />
  );
}
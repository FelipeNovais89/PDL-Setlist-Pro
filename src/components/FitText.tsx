import React, { useRef, useLayoutEffect, useState } from 'react';

export function FitText({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const updateScale = () => {
      if (!containerRef.current || !contentRef.current) return;
      
      const container = containerRef.current;
      const content = contentRef.current;
      
      // Save previous transform and reset to measure natural size
      const prevTransform = content.style.transform;
      content.style.transform = 'scale(1)';
      
      const containerWidth = container.clientWidth;
      const containerHeight = container.clientHeight;
      const contentWidth = content.scrollWidth;
      const contentHeight = content.scrollHeight;
      
      // Restore transform immediately in case setScale bails out
      content.style.transform = prevTransform;
      
      if (contentWidth === 0 || contentHeight === 0) return;
      
      const scaleX = containerWidth / contentWidth;
      const scaleY = containerHeight / contentHeight;
      const newScale = Math.min(scaleX, scaleY); // Allow scaling up and down
      
      setScale(newScale);
    };

    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [children]);

  return (
    <div ref={containerRef} className="w-full h-full overflow-hidden relative">
      <div 
        ref={contentRef} 
        className="absolute top-0 left-0 origin-top-left whitespace-pre"
        style={{ transform: `scale(${scale})`, fontSize: '1.25rem', lineHeight: '1.2' }}
      >
        {children}
      </div>
    </div>
  );
}

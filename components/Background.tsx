import React, { useState, useEffect } from 'react';
import { BACKGROUND_IMAGES } from '../constants';

interface BackgroundProps {
  isDark: boolean;
}

const Background: React.FC<BackgroundProps> = ({ isDark }) => {
  // Initialize with a random index so it doesn't always start on the first image
  const [currentIndex, setCurrentIndex] = useState(() => 
    Math.floor(Math.random() * BACKGROUND_IMAGES.length)
  );
  
  // Track loaded state for each image URL
  const [loadedImages, setLoadedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    // If there is only one image (or none), we don't need the interval
    if (BACKGROUND_IMAGES.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentIndex((prevIndex) => {
        let nextIndex;
        // Ensure we pick a new image different from the current one
        do {
          nextIndex = Math.floor(Math.random() * BACKGROUND_IMAGES.length);
        } while (nextIndex === prevIndex);
        return nextIndex;
      });
    }, 10000); // 10 seconds

    return () => clearInterval(interval);
  }, []);

  const handleImageLoad = (imgUrl: string) => {
    setLoadedImages(prev => ({ ...prev, [imgUrl]: true }));
  };

  return (
    <>
      {/* z-0 ensures it is above the body background but behind content */}
      <div
        className={`fixed inset-x-0 top-0 pointer-events-none z-0 overflow-hidden transition-colors duration-500 ${
          isDark ? 'bg-[#0f172a]' : 'bg-[#e6e8ee]'
        }`}
        style={{ height: 'var(--app-height, 100lvh)', minHeight: '100dvh' }}
      >
        {/* Images Layer with generous bleed so backdrop-filter near y=0 never samples edge dark pixels */}
        {BACKGROUND_IMAGES.map((img, index) => (
          <div
            key={img}
            className="absolute -top-16 -bottom-16 -left-8 -right-8 transition-opacity duration-[2000ms] ease-in-out overflow-hidden"
            style={{
              opacity: index === currentIndex ? 1 : 0,
              zIndex: 1
            }}
          >
            <img
              src={img}
              alt="Background"
              onLoad={() => handleImageLoad(img)}
              className={`w-full h-full object-cover transition-all duration-[1500ms] ease-out ${
                loadedImages[img] 
                  ? 'opacity-100 blur-0 scale-100' 
                  : 'opacity-0 blur-xl scale-110'
              }`}
            />
          </div>
        ))}
        
        {/* Dark Mode Overlay */}
        <div 
          className={`absolute inset-0 transition-colors duration-500 ease-in-out z-10 ${
            isDark ? 'bg-black/40' : 'bg-transparent'
          }`} 
        />
      </div>

      {/* Music Player - Fixed position, high z-index to be accessible */}
      <div className="fixed bottom-0 left-0 z-[100] w-auto">
        {React.createElement('meting-js', {
          server: "netease",
          type: "playlist",
          id: "9379069150",
          fixed: "true",
          autoplay: "true",
          theme: "#4ade80"
        })}
      </div>
    </>
  );
};

export default Background;
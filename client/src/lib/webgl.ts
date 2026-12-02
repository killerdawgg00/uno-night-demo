export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export const isTouch = () => typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;

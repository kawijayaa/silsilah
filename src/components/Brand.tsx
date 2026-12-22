import { TreePine } from 'lucide-react';
export default function Brand({ size = 26 }: { size?: number }) {
  return (
    <>
      <TreePine size={size} aria-hidden="true" />
      <span>silsilah</span>
    </>
  );
}

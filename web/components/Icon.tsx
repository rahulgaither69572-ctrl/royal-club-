export const Icon = ({ name, className = 'icon' }: { name: string; className?: string }) => (
    <svg className={className} aria-hidden="true"><use href={`#i-${name}`} /></svg>
);

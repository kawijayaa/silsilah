/** Title, one-line description and primary actions at the top of a management subpage. */
export default function SectionHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="section-header">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="section-header-actions">{children}</div>}
    </header>
  );
}

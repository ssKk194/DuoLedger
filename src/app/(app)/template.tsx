export default function AppTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="animate-tab-enter">{children}</div>;
}

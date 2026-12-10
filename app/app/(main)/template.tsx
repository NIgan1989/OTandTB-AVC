// Шаблон пересоздаётся при переходе между разделами, поэтому страница каждый раз плавно появляется.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page">{children}</div>;
}

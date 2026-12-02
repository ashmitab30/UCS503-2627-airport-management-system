export default function PageContainer({ children }) {
  return (
    <main className="w-full max-w-[1800px] mx-auto px-4 sm:px-8 py-8 flex-1">
      {children}
    </main>
  );
}

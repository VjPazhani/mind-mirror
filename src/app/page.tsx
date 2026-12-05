import { Diary } from "../components/diary.tsx";

export default function Home() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl space-y-6 px-5 py-10 sm:px-6">
      <h1 className="text-4xl font-semibold tracking-tight">mind-mirror</h1>
      <Diary />
    </main>
  );
}

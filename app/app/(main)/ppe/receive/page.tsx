import { redirect } from "next/navigation";

/** Отдельной страницы прихода больше нет: приход и новая позиция открываются окном на складе. */
export default async function PpeReceivePage({ searchParams }: { searchParams: Promise<{ ppe?: string }> }) {
  const id = Number((await searchParams).ppe) || 0;
  redirect(id ? `/ppe?open=receive&ppe=${id}` : "/ppe?open=receive");
}

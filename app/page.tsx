import { BoardApp } from "@/components/BoardApp";
import { BoardProvider } from "@/components/BoardProvider";

export default function Home() {
  return (
    <BoardProvider>
      <BoardApp />
    </BoardProvider>
  );
}

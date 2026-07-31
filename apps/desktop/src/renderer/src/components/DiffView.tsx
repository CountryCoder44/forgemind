interface Props {
  diff: string;
}

function lineKind(line: string): "add" | "remove" | "hunk" | "context" {
  if (line.startsWith("+++") || line.startsWith("---")) return "context";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "remove";
  if (line.startsWith("@@")) return "hunk";
  return "context";
}

export function DiffView({ diff }: Props): JSX.Element {
  if (diff.trim().length === 0) {
    return <p className="diff-empty">(no diff)</p>;
  }

  return (
    <pre className="diff-view">
      {diff.split("\n").map((line, index) => (
        <div key={index} className={`diff-line diff-line-${lineKind(line)}`}>
          {line.length > 0 ? line : " "}
        </div>
      ))}
    </pre>
  );
}

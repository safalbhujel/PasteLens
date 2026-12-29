export function Art({ src }: { src: string }) {
  return (
    <span className="sample-preview" aria-hidden="true">
      <img src={src} alt="" width={1536} height={1024} draggable={false} />
    </span>
  )
}

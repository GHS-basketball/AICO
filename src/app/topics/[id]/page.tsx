import { StudioApp } from "@/components/StudioApp";

export default async function TopicPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  return <StudioApp view="topic" topicId={params.id} />;
}

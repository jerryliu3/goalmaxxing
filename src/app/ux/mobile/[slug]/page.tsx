import { notFound } from "next/navigation";
import { APP_TABS } from "@/components/navigation/tabs";
import { MOBILE_CONCEPTS } from "@/features/ux-mobile/catalog";
import { MobileConceptPage } from "@/features/ux-mobile/concept-page";

export function generateStaticParams() {
  return MOBILE_CONCEPTS.map((concept) => ({ slug: concept.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const concept = MOBILE_CONCEPTS.find((item) => item.slug === slug);
  return { title: concept ? `${concept.name} · Mobile-first study` : "Mobile-first study" };
}

export default async function MobileConceptRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ slug }, { tab }] = await Promise.all([params, searchParams]);
  if (!MOBILE_CONCEPTS.some((concept) => concept.slug === slug)) notFound();
  const initialTab = APP_TABS.find((item) => item.key === tab)?.key ?? "calendar";
  return <MobileConceptPage key={slug} slug={slug} initialTab={initialTab} />;
}

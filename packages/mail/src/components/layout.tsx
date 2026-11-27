import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

/** Shared frame of every mail: a plain card, inline styles only (mail clients ignore most of the rest). */
const colors = { page: "#f4f4f5", card: "#ffffff", text: "#18181b", muted: "#71717a", border: "#e4e4e7" };

export function MailLayout({ preview, children, footer }: { preview: string; children: ReactNode; footer: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colors.page, margin: 0, padding: "32px 12px", fontFamily: font }}>
        <Container
          style={{
            maxWidth: 480,
            backgroundColor: colors.card,
            border: `1px solid ${colors.border}`,
            borderRadius: 12,
            padding: "32px 28px",
          }}
        >
          <Section>
            <Text style={{ margin: "0 0 24px", fontSize: 18, fontWeight: 700, color: colors.text }}>track</Text>
          </Section>
          {children}
          <Hr style={{ borderColor: colors.border, margin: "28px 0 16px" }} />
          <Text style={{ margin: 0, fontSize: 12, lineHeight: "18px", color: colors.muted }}>{footer}</Text>
        </Container>
      </Body>
    </Html>
  );
}

export const font = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
export const text = { fontSize: 15, lineHeight: "24px", color: colors.text, margin: "0 0 16px" } as const;
export const button = {
  backgroundColor: colors.text,
  color: "#ffffff",
  fontSize: 15,
  fontWeight: 600,
  textDecoration: "none",
  borderRadius: 8,
  padding: "12px 20px",
  display: "inline-block",
} as const;
export const small = { fontSize: 13, lineHeight: "20px", color: colors.muted, margin: "16px 0 0" } as const;

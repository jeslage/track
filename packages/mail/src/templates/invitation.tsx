import { Button, Link, Section, Text } from "@react-email/components";
import { button, MailLayout, small, text } from "../components/layout";

export type InvitationMailProps = {
  /** Who invited you, as their name. */
  inviterName: string;
  organization: string;
  /** The role in words, e.g. "member" or "project owner". */
  role: string;
  /** The invitation link (it is the secret: it works once, for this address). */
  link: string;
  /** When the link stops working. */
  expiresOn: string;
};

export const invitationSubject = (p: Pick<InvitationMailProps, "inviterName" | "organization">) =>
  `${p.inviterName} invited you to ${p.organization} on track`;

export default function InvitationMail({ inviterName, organization, role, link, expiresOn }: InvitationMailProps) {
  return (
    <MailLayout
      preview={`${inviterName} invited you to ${organization}`}
      footer={`You got this because ${inviterName} entered your address on a track server. If you don't know them, ignore this mail: nothing happens until someone uses the link.`}
    >
      <Text style={text}>
        <strong>{inviterName}</strong> invited you to <strong>{organization}</strong> on track as {role}.
      </Text>
      <Section style={{ margin: "24px 0" }}>
        <Button href={link} style={button}>
          Accept the invitation
        </Button>
      </Section>
      <Text style={small}>
        The link works once and until {expiresOn}. If the button doesn't work, open this address:
      </Text>
      <Text style={{ ...small, margin: "4px 0 0", wordBreak: "break-all" }}>
        <Link href={link} style={{ color: "inherit" }}>
          {link}
        </Link>
      </Text>
    </MailLayout>
  );
}

InvitationMail.PreviewProps = {
  inviterName: "Johannes",
  organization: "track",
  role: "member",
  link: "https://track.example.com/invite/Q1h3RkbXk9o2Yz0b",
  expiresOn: "4 December 2026",
} satisfies InvitationMailProps;

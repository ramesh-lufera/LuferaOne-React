import { Redirect, useLocalSearchParams } from 'expo-router';
import LegalPolicyScreen from '@/components/legal-policy-screen';
import { isPolicyKind } from '../../services/legalPolicies';

export default function LegalPolicyPage() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return isPolicyKind(kind) ? <LegalPolicyScreen kind={kind} /> : <Redirect href="/more" />;
}

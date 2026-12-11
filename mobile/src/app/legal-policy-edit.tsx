import { Redirect, useLocalSearchParams } from 'expo-router';
import LegalPolicyScreen from '@/components/legal-policy-screen';
import { isPolicyKind } from '../../services/legalPolicies';

export default function EditLegalPolicyPage() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return isPolicyKind(kind) ? <LegalPolicyScreen kind={kind} editing /> : <Redirect href="/more" />;
}

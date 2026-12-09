import { useEffect, useState } from 'react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import { useAccessUser } from '../helper/AccessContext';
import FormBuilderOverview from './FormBuilderOverview';
import { fetchForms, formStorageKeys } from './formBuilderStorage';
import './WizardPage.css';

function SavedWizardForms() {
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchForms(null, controller.signal)
      .then(({ forms }) => {
        if (!controller.signal.aborted) {
          setResult({ forms: forms.filter(({ draft }) => draft.savedFromWizard) });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ unavailable: true });
      });
    return () => controller.abort();
  }, []);

  return <FormBuilderOverview wizard forms={result?.forms ?? []} loading={!result} unavailable={result?.unavailable} />;
}

export default function WizardPage() {
  const user = useAccessUser();

  return (
    <MasterLayout>
      <div className="wizard-library">
        <ModulePageHeader title="Wizard" backTo="/form-builder" />
        <SavedWizardForms key={formStorageKeys(user).collection} />
      </div>
    </MasterLayout>
  );
}

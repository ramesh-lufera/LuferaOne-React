import type { PropsWithChildren } from 'react';
import { View } from 'react-native';

import { BottomTabs } from '@/components/bottom-tabs';
import { CurrentUserContext, useCurrentUser } from '@/hooks/use-current-user';

export function MorePageLayout({ children, disabled }: PropsWithChildren<{ disabled?: boolean }>) {
  const account = useCurrentUser();
  return (
    <CurrentUserContext.Provider value={account}>
      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>{children}</View>
        {account.user && <BottomTabs role={account.user.role} active="More" nested disabled={disabled} />}
      </View>
    </CurrentUserContext.Provider>
  );
}

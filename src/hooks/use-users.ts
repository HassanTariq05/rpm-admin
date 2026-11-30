import { useQuery } from '@tanstack/react-query'
import { useUserService, type UserPayload } from '@/services/user-services/user-services'
import { useAdminMutation, useAdminScope } from '@/hooks/use-administration'
import { useAuthStore } from '@/stores/auth-store'

export function useUsers() {
  const service = useUserService()
  const scope = useAdminScope()
  return useQuery({
    queryKey: ['users', 'list', scope.isSuperAdmin ? 'all' : scope.orgId, scope.user?.id],
    queryFn: () => (scope.isSuperAdmin ? service.getAll() : service.getByOrgId(scope.orgId!)),
    enabled: scope.ready && (scope.isSuperAdmin || !!scope.orgId),
  })
}

export function useUsersByRoleName(roleName: string, enabled: boolean) {
  const service = useUserService()
  const scope = useAdminScope()
  const token = useAuthStore((state) => state.auth.accessToken)
  return useQuery({
    queryKey: [
      'users',
      'by-role',
      roleName,
      scope.isSuperAdmin ? 'all' : scope.orgId,
      scope.user?.id,
      scope.user?.role?.name,
    ],
    queryFn: ({ signal }) => service.getByRoleName(roleName, signal),
    enabled: enabled && !!token && scope.ready && (scope.isSuperAdmin || !!scope.orgId),
    retry: false,
  })
}
export function useCreateUser() {
  return useAdminMutation(useUserService().create, 'User created successfully.', ['users'])
}
export function useUpdateUser() {
  const service = useUserService()
  return useAdminMutation(
    ({ id, payload }: { id: string; payload: UserPayload }) => service.update(id, payload),
    'User updated successfully.',
    ['users'],
  )
}

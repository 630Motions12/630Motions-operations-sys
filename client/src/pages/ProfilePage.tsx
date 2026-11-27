import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileDown, FileText, KeyRound, LogOut, Save, ShieldCheck, Trash2, Upload, UserCircle } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { imageToDataUrl } from '../lib/files';
import { useAuth } from '../auth/AuthContext';
import { useLookups } from '../components/LookupContext';
import { useToast } from '../components/ToastProvider';
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, Field, PageHeader } from '../components/ui';

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator',
  manager: 'Manager',
  staff: 'Team member',
};

interface MyEmployee {
  id: number;
  employeeNo: string;
  fullName: string;
  position: string | null;
  serviceName: string | null;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  nationalId: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  employmentStatus: string;
  hireDate: string | null;
  photoData: string | null;
  cvFileName: string | null;
  cvUploadedAt: string | null;
}

const draftFrom = (employee: MyEmployee) => ({
  email: employee.email ?? '',
  phone: employee.phone ?? '',
  dateOfBirth: employee.dateOfBirth ? employee.dateOfBirth.slice(0, 10) : '',
  nationalId: employee.nationalId ?? '',
  address: employee.address ?? '',
  emergencyContactName: employee.emergencyContactName ?? '',
  emergencyContactPhone: employee.emergencyContactPhone ?? '',
});

const day = (value: string | null | undefined) => (value ? value.slice(0, 10) : '—');

export default function ProfilePage() {
  const { user, logout, updateAccountEmail, updateAccountPhoto } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const lookups = useLookups();
  const queryClient = useQueryClient();

  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [accountEmail, setAccountEmail] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [draft, setDraft] = useState(() => draftFrom({} as MyEmployee));
  const [photo, setPhoto] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [removingCv, setRemovingCv] = useState(false);
  const [confirmRemoveCv, setConfirmRemoveCv] = useState(false);
  const [loadedEmployee, setLoadedEmployee] = useState<number | null>(null);

  const employeeQuery = useQuery({
    queryKey: ['/people/me'],
    queryFn: () => api.get<MyEmployee | null>('/people/me'),
  });
  const employee = employeeQuery.data?.data ?? null;

  useEffect(() => {
    setAccountEmail(user?.email ?? '');
  }, [user?.email]);

  useEffect(() => {
    if (!employee || loadedEmployee === employee.id) return;
    setDraft(draftFrom(employee));
    setLoadedEmployee(employee.id);
  }, [employee, loadedEmployee]);

  useEffect(() => {
    setPhoto(user?.photoData ?? employee?.photoData ?? '');
  }, [user?.photoData, employee?.photoData]);

  if (!user) return null;

  const services = user.serviceIds ?? [];

  const signOutEverywhere = async () => {
    setSigningOut(true);
    try {
      await api.post('/auth/logout-all');
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setSigningOut(false);
      toast.error(errorMessage(error));
    }
  };

  const saveAccountEmail = async () => {
    setSavingEmail(true);
    try {
      await updateAccountEmail(accountEmail.trim());
      toast.success('Sign-in email updated.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingEmail(false);
    }
  };

  const saveDetails = async () => {
    setSavingDetails(true);
    try {
      const response = await api.patch<MyEmployee>('/people/me', { ...draft });
      queryClient.setQueryData(['/people/me'], response);
      toast.success('Your details were saved.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSavingDetails(false);
    }
  };

  const setAccountPhoto = async (value: string | null) => {
    setPhotoBusy(true);
    try {
      await updateAccountPhoto(value);
      await employeeQuery.refetch();
      toast.success(value ? 'Passport photo updated.' : 'Passport photo removed.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPhotoBusy(false);
    }
  };

  const pickPhoto = async (file: File) => {
    setPhotoBusy(true);
    try {
      const dataUrl = await imageToDataUrl(file);
      await setAccountPhoto(dataUrl);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPhotoBusy(false);
    }
  };

  const uploadCv = async (file: File) => {
    if (!['pdf', 'doc', 'docx'].includes(file.name.split('.').pop()?.toLowerCase() ?? '')) {
      toast.error('Upload a PDF or Word document.');
      return;
    }
    setUploadingCv(true);
    try {
      await api.upload('/people/me/cv', file);
      await employeeQuery.refetch();
      toast.success('Your CV was uploaded.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setUploadingCv(false);
    }
  };

  const removeCv = async () => {
    setRemovingCv(true);
    try {
      await api.delete('/people/me/cv');
      await employeeQuery.refetch();
      setConfirmRemoveCv(false);
      toast.success('Your CV was removed.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setRemovingCv(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="My account"
        title={user.fullName}
        subtitle="Your profile, contact details and session security."
        actions={
          <Link to="/change-password">
            <Button variant="gold" icon={<KeyRound size={15} />}>
              Change password
            </Button>
          </Link>
        }
      />

      <div className="dashboard-grid">
        <Card>
          <div className="row" style={{ gap: 16, alignItems: 'center', marginBottom: 20 }}>
            <Avatar name={user.fullName} size="lg" src={user.photoData ?? employee?.photoData} />
            <div>
              <h2 style={{ fontSize: 22 }}>{user.fullName}</h2>
              <p className="muted small">@{user.username}</p>
              <div className="row" style={{ gap: 6, marginTop: 8 }}>
                <Badge tone={user.role === 'admin' ? 'gold' : user.role === 'manager' ? 'blue' : 'slate'}>{ROLE_LABEL[user.role]}</Badge>
                {user.mustChangePassword ? <Badge tone="amber">Password change pending</Badge> : null}
              </div>
            </div>
          </div>
          <dl className="kv">
            <dt>Username</dt>
            <dd>@{user.username}</dd>
            <dt>Email</dt>
            <dd>{user.email ?? '—'}</dd>
            <dt>Role</dt>
            <dd>{ROLE_LABEL[user.role]}</dd>
            <dt>Service scope</dt>
            <dd>
              {services.length ? (
                <div className="row" style={{ gap: 5 }}>
                  {services.map((serviceId) => (
                    <Badge key={serviceId} tone="slate">
                      {lookups.services.find((option) => String(option.value) === serviceId)?.label ?? serviceId}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span>All services</span>
              )}
            </dd>
            {employee ? (
              <>
                <dt>Employee no.</dt>
                <dd>{employee.employeeNo}</dd>
                <dt>Position</dt>
                <dd>{employee.position ?? '—'}</dd>
                <dt>Service line</dt>
                <dd>{employee.serviceName ?? '—'}</dd>
                <dt>Hire date</dt>
                <dd>{day(employee.hireDate)}</dd>
                <dt>Status</dt>
                <dd>{employee.employmentStatus}</dd>
              </>
            ) : null}
          </dl>
        </Card>

        <div className="stack">
          <Card>
            <CardHeader title="Passport photo" subtitle="Shown across your portal and to administrators on your record." />
            <div className="photo-field">
              <div className="photo-preview passport">{photo ? <img src={photo} alt="Passport photo" /> : <span className="muted small">No photo</span>}</div>
              <div className="photo-actions">
                <label className="btn btn-ghost btn-sm photo-pick">
                  <Upload size={14} />
                  <span>{photoBusy ? 'Saving…' : photo ? 'Replace photo' : 'Upload photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    disabled={photoBusy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void pickPhoto(file);
                      event.target.value = '';
                    }}
                  />
                </label>
                {photo ? (
                  <Button variant="ghost" size="sm" disabled={photoBusy} onClick={() => void setAccountPhoto(null)}>
                    Remove
                  </Button>
                ) : null}
                <span className="muted small">JPEG, PNG or WebP. Resized automatically.</span>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Sign-in email" subtitle="You can sign in with this email or your username." />
            <Field label="Email address" htmlFor="account-email" hint="Used only for signing in and account notices.">
              <input
                id="account-email"
                type="email"
                className="input"
                value={accountEmail}
                onChange={(event) => setAccountEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <div className="form-actions">
              <Button
                variant="ghost"
                icon={<Save size={15} />}
                loading={savingEmail}
                disabled={accountEmail.trim() === (user.email ?? '')}
                onClick={() => void saveAccountEmail()}
              >
                Save email
              </Button>
            </div>
          </Card>

          <Card tone="gold">
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <ShieldCheck size={20} />
              <div>
                <strong>Session security</strong>
                <p className="muted small" style={{ marginTop: 5 }}>
                  Access tokens are short-lived and refreshed with a rotating, HTTP-only cookie. Signing out everywhere revokes all refresh tokens for
                  this account.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<LogOut size={14} />}
                  style={{ marginTop: 12 }}
                  onClick={() => setConfirming(true)}
                >
                  Sign out everywhere
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {employeeQuery.isLoading ? null : !employee ? (
        <Card className="mt-24">
          <CardHeader title="Employee record" subtitle="Your sign-in account is not linked to an employee record yet." />
          <div className="row" style={{ gap: 8 }}>
            <UserCircle size={16} />
            <span className="muted small">
              You can keep your passport photo and sign-in email up to date above. Ask an administrator to link your employee record for contact
              details and CV storage.
            </span>
          </div>
        </Card>
      ) : (
        <Card className="mt-24">
          <CardHeader
            title="My details"
            subtitle="Keep your contact information up to date. Salary and bank details are maintained by an administrator."
          />
          <div className="form-grid">
            <Field label="Contact email" htmlFor="employee-email" hint="Shown to administrators on your employee record.">
              <input
                id="employee-email"
                type="email"
                className="input"
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              />
            </Field>
            <Field label="Phone" htmlFor="employee-phone">
              <input
                id="employee-phone"
                type="text"
                className="input"
                value={draft.phone}
                onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              />
            </Field>
            <Field label="Date of birth" htmlFor="employee-dob">
              <input
                id="employee-dob"
                type="date"
                className="input"
                value={draft.dateOfBirth}
                onChange={(event) => setDraft({ ...draft, dateOfBirth: event.target.value })}
              />
            </Field>
            <Field label="National ID" htmlFor="employee-national-id">
              <input
                id="employee-national-id"
                type="text"
                className="input"
                value={draft.nationalId}
                onChange={(event) => setDraft({ ...draft, nationalId: event.target.value })}
              />
            </Field>
            <Field label="Home address" htmlFor="employee-address" className="span-2">
              <input
                id="employee-address"
                type="text"
                className="input"
                value={draft.address}
                onChange={(event) => setDraft({ ...draft, address: event.target.value })}
              />
            </Field>
            <Field label="Emergency contact name" htmlFor="employee-ec-name">
              <input
                id="employee-ec-name"
                type="text"
                className="input"
                value={draft.emergencyContactName}
                onChange={(event) => setDraft({ ...draft, emergencyContactName: event.target.value })}
              />
            </Field>
            <Field label="Emergency contact phone" htmlFor="employee-ec-phone">
              <input
                id="employee-ec-phone"
                type="text"
                className="input"
                value={draft.emergencyContactPhone}
                onChange={(event) => setDraft({ ...draft, emergencyContactPhone: event.target.value })}
              />
            </Field>
          </div>
          <div className="form-actions">
            <Button variant="gold" icon={<Save size={15} />} loading={savingDetails} onClick={() => void saveDetails()}>
              Save my details
            </Button>
          </div>
        </Card>
      )}

      {employee ? (
        <Card className="mt-24">
          <CardHeader title="My CV" subtitle="PDF or Word document, up to 8 MB. Only administrators and you can open it." />
          <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <FileText size={18} />
            <span>{employee.cvFileName ? employee.cvFileName : <span className="muted small">No CV uploaded yet.</span>}</span>
            {employee.cvFileName ? <span className="muted small">Uploaded {day(employee.cvUploadedAt)}</span> : null}
            <div className="row" style={{ gap: 8, marginLeft: 'auto' }}>
              <label className="btn btn-ghost btn-sm photo-pick">
                <Upload size={14} />
                <span>{uploadingCv ? 'Uploading…' : employee.cvFileName ? 'Replace CV' : 'Upload CV'}</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  hidden
                  disabled={uploadingCv}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadCv(file);
                    event.target.value = '';
                  }}
                />
              </label>
              {employee.cvFileName ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<FileDown size={14} />}
                    onClick={() => void api.download(`/people/${employee.id}/cv`, undefined, employee.cvFileName ?? 'cv')}
                  >
                    Download
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Trash2 size={14} />} onClick={() => setConfirmRemoveCv(true)}>
                    Remove
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      <Card className="mt-24">
        <CardHeader title="Workspace access" subtitle={`Signed in to ${lookups.company?.name ?? '630 Motions'}.`} />
        <div className="grid-3">
          <div>
            <span className="eyebrow">Company</span>
            <p style={{ marginTop: 5 }}>{lookups.company?.name ?? '630 MOTIONS'}</p>
          </div>
          <div>
            <span className="eyebrow">Workspace currency</span>
            <p style={{ marginTop: 5 }}>{lookups.currency}</p>
          </div>
          <div>
            <span className="eyebrow">Support</span>
            <p style={{ marginTop: 5 }}>{lookups.company?.email ?? 'hello@630motions.com'}</p>
          </div>
        </div>
        <div className="row" style={{ gap: 8, marginTop: 18 }}>
          <UserCircle size={16} />
          <span className="muted small">Contact an administrator if your role or service scope needs to change.</span>
        </div>
      </Card>

      <ConfirmDialog
        open={confirming}
        title="Sign out everywhere"
        message="This revokes every active session for your account, including this one. You will need to sign in again."
        confirmLabel="Sign out everywhere"
        busy={signingOut}
        tone="gold"
        onCancel={() => setConfirming(false)}
        onConfirm={() => void signOutEverywhere()}
      />

      <ConfirmDialog
        open={confirmRemoveCv}
        title="Remove your CV"
        message="The stored file will be deleted. Administrators will no longer be able to download it."
        confirmLabel="Remove CV"
        busy={removingCv}
        tone="danger"
        onCancel={() => setConfirmRemoveCv(false)}
        onConfirm={() => void removeCv()}
      />
    </div>
  );
}

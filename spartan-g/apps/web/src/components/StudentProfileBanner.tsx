import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { profileRepository } from '@spartan-g/shared-services';
import type { ProfileDocument } from '@spartan-g/shared-types';
import { useAuth } from '../hooks/useAuth';
import { useCampuses } from '../hooks/useCampuses';

export interface StudentNextStep {
  title: string;
  description: string;
  to: string;
  action: string;
}

export function StudentProfileBanner({ nextStep }: { nextStep: StudentNextStep }) {
  const { user } = useAuth();
  const { campuses } = useCampuses();
  const [profile, setProfile] = useState<ProfileDocument | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setProfile(null);
    setFailed(false);
    if (user?.uid) profileRepository.getById(user.uid).then((value) => {
      if (active) setProfile(value);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [user?.uid]);

  const campus = profile?.campus || user?.campus;
  const campusLabel = campus
    ? campuses.find((item) => item.key === campus)?.label.replace(/\s*[–-].*$/, '') || campus
    : 'Campus not set';
  const nameParts = (user?.displayName || 'Student').trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || 'Student';
  return (
    <section className="student-profile-banner surface-card student-hero-surface" aria-labelledby="sd-hero-heading">
      <div className="student-profile-main">
        <div className="student-hero-copy">
          <p className="student-eyebrow">Your student guidance space</p>
          <h1 id="sd-hero-heading">Welcome back, {firstName}</h1>
          <div className="student-hero-pills"><span>{campusLabel}</span>{profile?.institution && <span>{profile.institution}</span>}</div>
          {(!profile?.institution || failed) && <Link className="student-profile-prompt" to="/student/profile">Complete your profile <span aria-hidden="true">→</span></Link>}
        </div>
      </div>
      <div className="student-hero-next surface-card">
        <p className="student-eyebrow">Your next step</p>
        <h2>{nextStep.title}</h2>
        <p>{nextStep.description}</p>
        <Link className="student-soft-button" to={nextStep.to}>{nextStep.action}</Link>
      </div>
    </section>
  );
}

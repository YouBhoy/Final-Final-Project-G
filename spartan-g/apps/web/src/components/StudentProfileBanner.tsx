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

  useEffect(() => {
    let active = true;
    setProfile(null);
    if (user?.uid) profileRepository.getById(user.uid).then((value) => {
      if (active) setProfile(value);
    }).catch((error) => {
      if (active) console.error('Failed to load student profile for dashboard banner:', error);
    });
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
          <h1 id="sd-hero-heading" className="portal-page-title">Welcome back, {firstName}</h1>
          <div className="student-hero-pills"><span>{campusLabel}</span>{profile?.institution && <span>{profile.institution}</span>}</div>
        </div>
      </div>
      <div className="student-hero-next surface-card">
        <h2>{nextStep.title}</h2>
        <p>{nextStep.description}</p>
        <Link className="student-soft-button" to={nextStep.to}>{nextStep.action}</Link>
      </div>
    </section>
  );
}

// A missing override keeps the continuous preset, including 25 and 75.
export default function waterDetail(camera) {
  const quality = camera.userData?.quality;
  return quality?.water ?? quality?.percent;
}

// The page at /pages/feed-form.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { ContentStudio, StudioHead } from '../../components/content/content-studio.jsx';
import { StorySharePanel } from '../../components/content/story-share-panel.jsx';
import { Field, FormSection } from '../../components/shared/form-section.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => (
  <StudioHead
    title="Feed Studio"
    styles={['pages/content-form', 'story-share-card']}
    scripts={['cloudinary-upload', 'story-share-card', 'story-layout-editor']}
  />
);

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>.
// A post holds up to 10 photos/videos, shown as a swipeable carousel on the Feed (like Instagram).
// The first item is saved as `image` (+ `videoPublicId`); the rest go in `images`.
// A story shows at the top of the Feed for 24 hours; its caption is optional.
const MAX_ITEMS = 10;
const isVideoFile = file => ['video/mp4', 'video/webm'].includes(file.type);
const release = item => {
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
};
const mediaUrl = entry => (typeof entry === 'string' ? entry : entry?.url || '');

export function App() {
  const [format, setFormat] = useState('post');
  // { url, publicId } once uploaded, or { file, previewUrl } before upload.
  const [items, setItems] = useState([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach(release), []);
  const story = format === 'story';

  function add(event, say) {
    const input = event.currentTarget;
    say('');
    const files = [...input.files];
    input.value = '';
    const next = [...itemsRef.current];
    for (const file of files) {
      if (next.length >= MAX_ITEMS) {
        say(`A post can have up to ${MAX_ITEMS} photos or videos.`);
        break;
      }
      const video = isVideoFile(file);
      if (
        (!video && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) ||
        file.size > (video ? 50 : 10) * 1024 * 1024 ||
        !file.size
      ) {
        say('Choose PNG, JPG or WebP images up to 10 MB, or MP4 / WebM videos up to 50 MB.');
        continue;
      }
      next.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    setItems(next);
  }
  async function collect(form, say) {
    const value = id => form.elements[id].value;
    const payload = {
      format,
      title: value('titleInput').trim() || (story ? 'Story' : ''),
      date: value('dateInput'),
      time: value('timeInput'),
      description: value('descInput')
    };
    const list = itemsRef.current.map(item => ({ ...item }));
    const waiting = list.filter(item => item.file);
    if (waiting.length) {
      const input = form.elements.imageInput;
      input.disabled = true;
      try {
        for (const [step, item] of waiting.entries()) {
          const video = isVideoFile(item.file);
          say(`Uploading ${video ? 'video' : 'photo'} ${step + 1} of ${waiting.length}…`);
          const uploaded = video ? await window.uploadFeedVideo(item.file) : await window.uploadImageToCloudinary(item.file, 'feed');
          release(item);
          delete item.file;
          delete item.previewUrl;
          item.url = uploaded.url;
          item.publicId = video ? uploaded.publicId : '';
        }
        say('');
      } finally {
        input.disabled = list.length >= MAX_ITEMS;
        itemsRef.current = list;
        setItems(list);
      }
    }
    const [first, ...rest] = list;
    return {
      ...payload,
      image: first?.url || '',
      videoPublicId: first?.publicId || '',
      images: rest.map(item => ({ url: item.url, ...(item.publicId ? { publicId: item.publicId } : {}) }))
    };
  }
  function fill(form, item) {
    itemsRef.current.forEach(release);
    setFormat(item.format === 'story' ? 'story' : 'post');
    for (const [id, key] of [
      ['titleInput', 'title'],
      ['dateInput', 'date'],
      ['timeInput', 'time'],
      ['descInput', 'description']
    ])
      form.elements[id].value = item[key] || '';
    const rest = Array.isArray(item.images) ? item.images : [];
    setItems(
      [item.image, ...rest]
        .map(mediaUrl)
        .filter(Boolean)
        .map((url, index) => ({ url, publicId: index ? rest[index - 1]?.publicId || '' : item.videoPublicId || '' }))
    );
  }
  function reset() {
    itemsRef.current.forEach(release);
    setItems([]);
    setFormat('post');
  }

  return (
    <ContentStudio
      type="feed"
      pageTitle="Feed Studio"
      label="FEED MODULE"
      formTitle="New feed post"
      listTitle="Your feed"
      collect={collect}
      fill={fill}
      reset={reset}
      after={ready => (
        <>
          {' '}
          <StorySharePanel mode="club" enabled={ready} />
        </>
      )}
    >
      {say => (
        <>
          <FormSection title="Share as">
            <fieldset className="choice-cards" aria-label="Share as">
              <label>
                <input type="radio" name="feedFormat" value="post" checked={!story} onChange={() => setFormat('post')} />
                <strong>Post</strong>
              </label>
              <label>
                <input type="radio" name="feedFormat" value="story" checked={story} onChange={() => setFormat('story')} />
                <strong>Story</strong>
              </label>
            </fieldset>
          </FormSection>
          <FormSection title={story ? 'Story' : 'Post'}>
            <Field input="titleInput" label={story ? 'Caption (optional)' : 'Title'} wide>
              <input id="titleInput" required={!story} />
            </Field>
            <Field input="descInput" label="Description (optional)" wide>
              <textarea id="descInput" />
            </Field>
            <Field input="imageInput" label="Photos or videos (required for review)" wide>
              <input
                id="imageInput"
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                aria-describedby="feedMediaHint"
                disabled={items.length >= MAX_ITEMS}
                onChange={event => add(event, say)}
              />
              <small id="feedMediaHint" className="meta">
                Up to 10
              </small>
              <div id="feedMediaPreview">
                {items.map((item, index) => {
                  const video = item.file ? isVideoFile(item.file) : window.FeedMedia.isVideo(item.url);
                  const src = item.previewUrl || item.url;
                  return (
                    <div className="feed-form-tile" key={src}>
                      {video ? (
                        <video className="feed-form-media" src={src} muted playsInline preload="metadata" />
                      ) : (
                        <img className="feed-form-media" src={src} alt={`Post media ${index + 1}`} />
                      )}
                      <button
                        type="button"
                        className="feed-form-remove"
                        aria-label={`Remove item ${index + 1}`}
                        onClick={() => {
                          release(item);
                          setItems(list => list.filter(entry => entry !== item));
                        }}
                      >
                        ×
                      </button>
                      {index === 0 && <span className="feed-form-first">Cover</span>}
                    </div>
                  );
                })}
              </div>
            </Field>
          </FormSection>
          <FormSection title="Date (optional)">
            <Field input="dateInput" label="Post date">
              <input id="dateInput" type="date" />
            </Field>
            <Field input="timeInput" label="Time">
              <input id="timeInput" type="time" />
            </Field>
          </FormSection>
        </>
      )}
    </ContentStudio>
  );
}

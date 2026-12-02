---
layout: section
title: Art
subtitle: Still images, realtime rendering, and experiments from across the years.
description: "Selected real-time graphics, personal CGI scenes, and earlier experiments by Ondrej Vanka."
image: /assets/img/renders-stills/utds-render.png
permalink: /art/
index_label: "03"
wide: true
---
<div class="project-grid art-grid">
  <a class="project-card" href="{{ '/realtime-art/' | relative_url }}">
    {% include preview-image.html src="/assets/img/renders-rt/ark-volumetric-rendering.jpg" alt="Volumetric lighting in The Stonemason ARK" %}
    <div class="project-card-body">
      <p class="eyebrow">01 / In motion</p>
      <h2>Realtime art</h2>
      <p>Engine development, shaders, terrain visualization, and interactive rendering. A mix of project work and experiments.</p>
      <span class="text-link">Explore realtime work <span aria-hidden="true">&#8594;</span></span>
    </div>
  </a>
  <a class="project-card" href="{{ '/static-art/' | relative_url }}">
    {% include preview-image.html src="/assets/img/renders-stills/utds-render.png" alt="Dead Station science-fiction interior render" %}
    <div class="project-card-body">
      <p class="eyebrow">02 / Still frames</p>
      <h2>Static art</h2>
      <p>Personal CGI scenes, fan art, blockouts, and material studies, including older work from Cinema 4D and Blender.</p>
      <span class="text-link">Explore still images <span aria-hidden="true">&#8594;</span></span>
    </div>
  </a>
</div>
<p class="section-note">Looking for the engineering behind the images? Start with the <a href="{{ '/projects/' | relative_url }}">project overviews</a>.</p>

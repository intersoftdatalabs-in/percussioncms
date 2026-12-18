/*
 * Copyright 1999-2025 Percussion Software, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.services.assembly.impl.nav;

import com.percussion.cms.PSCmsException;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.assembly.IPSAssemblyResult;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSProxyNode;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.impl.nav.PSNavHelper.PSSectionTypeEnum;
import com.percussion.services.contentmgr.IPSNode;
import com.percussion.services.filter.PSFilterException;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.system.utils.jsr170.PSProperty;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.jsr170.PSNodeIterator;
import com.percussion.utils.jsr170.PSPropertyIterator;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import javax.jcr.AccessDeniedException;
import javax.jcr.ItemNotFoundException;
import javax.jcr.Node;
import javax.jcr.Property;
import javax.jcr.RepositoryException;

import org.apache.commons.collections4.MultiValuedMap;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * This invocation handler wraps the behavior of the content node, augmenting it
 * with additional properties. The navon node appears to have children, which
 * are loaded using the relationship manager and the nav configuration.
 *
 * @author dougrand
 *
 */
public class PSNavonNodeInvocationHandler implements InvocationHandler
{
   private static final Logger ms_log = LogManager.getLogger(PSNavonNodeInvocationHandler.class);

   private static final String NAV_PROXIED_NODE = "nav:proxiedNode";

   private static final String NAV_PREFIX = "nav:";

   private static final String NAV_LANDING_PAGE = "nav:landingPage";

   private static final String NAV_AXIS = "nav:axis";

   private static final String NAV_URL = "nav:url";

   private static final String NAV_LEAF = "nav:leaf";

   private static final String NAV_SELECTED_IMAGE = "nav:selectedImage";

   private static final String[] NAV_PROPERTIES =
   {
      NAV_URL, NAV_LANDING_PAGE, NAV_AXIS, NAV_LEAF, NAV_SELECTED_IMAGE,
      NAV_PROXIED_NODE
   };
   private static final String NAV_TYPE_FIELD = "rx:no_type";

   private static final String NAV_EXTERNAL_URL_FIELD = "rx:no_externalUrl";

   /**
    * This contains the node that is being proxied
    */
   private IPSNode m_containedNode = null;

   /**
    * The proxy node itself, which contains {@link #m_containedNode} node.
    */
   private IPSProxyNode m_proxyNode = null;

   /**
    * Contains the axis of the node. Set in the ctor, never modified after.
    */
   private PSNavAxisEnum m_axis = PSNavAxisEnum.NONE;

   /**
    * The landing page node. Initialized on first access, but may be <code>null</code>
    */
   private Property m_landingPage = null;

   /**
    * Holds the axis property object, calculated on first access.
    */
   private Property m_axisProp = null;

   /**
    * The URL for the landing page. Initialized on first access.
    */
   private Property m_landingPageUrl = null;

   /**
    * True if this is a leaf. Initialized on first access.
    */
   private Property m_isLeaf = null;

   /**
    * The specific selected nav image. Initialized on first access.
    */
   private Property m_selectedNavImage = null;

   /**
    * Related children for image and managed nav submenu. Initialized on first
    * access.
    */
   private MultiValuedMap<String, Node> m_children = null;

   /**
    * Navigation configuration, never <code>null</code> after ctor
    */
   private PSNavHelper m_helper;

   /**
    * Set to <code>true</code> when the landing page information is initialized
    */
   private boolean m_landingPageInitialized = false;

   /**
    * The section type defaulted to the PSSectionTypeEnum.section
    */
   private PSSectionTypeEnum m_sectionType = PSSectionTypeEnum.section;

   /**
    * Construct the invocation handler
    *
    * @param helper the navigation helper, never <code>null</code>
    * @param current the current node, never <code>null</code>
    * @param axis the axis, never <code>null</code>
    * @param type the type of the section, if <code>null</code> set it to PSSectionTypeEnum.section
    */
   public PSNavonNodeInvocationHandler(PSNavHelper helper, IPSNode current,
         PSNavAxisEnum axis, PSSectionTypeEnum type) {
      if (helper == null)
      {
         throw new IllegalArgumentException("helper may not be null");
      }
      if (current == null)
      {
         throw new IllegalArgumentException("current may not be null");
      }
      if (axis == null)
      {
         throw new IllegalArgumentException("axis may not be null");
      }
      if(type == null)
      {
         type = PSSectionTypeEnum.section;
      }

      m_helper = helper;
      m_axis = axis;
      m_containedNode = current;
      m_sectionType = type;
   }


   /**
    * Sets the proxy node, which the current node itself.
    *
    * @param proxyNode the new proxy node, never <code>null</code>.
    */
   public void setProxyNode(IPSProxyNode proxyNode)
   {
      m_proxyNode = proxyNode;
   }


   public Object invoke(Object proxy, Method method, Object[] args)
         throws Throwable
   {
      try {
         return dispatchInvoke(proxy, method, args);
      } catch (InvocationTargetException e) {
         throw e.getCause();
      }
   }

   /**
    * Routes a proxied node call to its interceptor or to the contained node,
    * in the original {@link #invoke} priority order (#8471; guard-clause
    * extraction — same matches, same order, same fall-through delegate).
    */
   private Object dispatchInvoke(Object proxy, Method method, Object[] args)
         throws Throwable
   {
      String mname = method.getName();
      if (mname.equals("getProperty"))
      {
         return getProperty((Node) proxy, method, args);
      }
      if (mname.startsWith("getNode"))
      {
         return getNodes(method, args);
      }
      if (mname.startsWith("getAncestors"))
      {
         return getAncestors();
      }
      if (mname.startsWith("getProperties"))
      {
         return getPropertiesWithNavProperties((Node) proxy, method, args);
      }
      if (mname.equals("getRoot"))
      {
         return m_helper.getRoot(m_proxyNode);
      }
      return method.invoke(m_containedNode, args);
   }

   /**
    * Delegates {@code getProperties*} to the contained node and adds every
    * nav property to the returned iterator (#8471; extracted from
    * {@link #invoke} unchanged).
    */
   private Object getPropertiesWithNavProperties(Node proxy, Method method, Object[] args)
         throws IllegalAccessException, InvocationTargetException, RepositoryException,
         PSCmsException, PSAssemblyException, PSFilterException
   {
      PSPropertyIterator iter =
         (PSPropertyIterator) method.invoke(m_containedNode, args);

      // Add nav properties. Copy from Map<?,?> (PSItemIterator.getMap) into a
      // typed HashMap — diamond + wildcard source does not infer K=String.
      Map<String, Property> map = copyPropertyMap(iter.getMap());
      for(String prop : NAV_PROPERTIES)
      {
         Property p = getNavProperty(proxy, prop);
         map.put(prop, p);
      }
      iter.setMap(map);

      return iter;
   }

   /**
    * Figure out whether we're calling the proxied object's getNodes method or
    * intercepting
    *
    * @param method the method, never <code>null</code>
    * @param args the arguments, never <code>null</code>
    * @return the result
    * @throws IllegalArgumentException
    * @throws IllegalAccessException
    * @throws InvocationTargetException
    * @throws PSCmsException
    * @throws RepositoryException
    * @throws PSFilterException
    */
   private Object getNodes(@SuppressWarnings("unused")
   Method method, Object[] args) throws IllegalArgumentException,
         IllegalAccessException, InvocationTargetException, PSCmsException,
         RepositoryException, PSFilterException
   {
      if (args == null || args.length == 0)
      {
         return method.invoke(m_containedNode, args); // getNodes()
      }
      else
      {
            loadNavChildren();

         // We treat getNode(String name) and getNodes(String pathpattern)
         // the same here.
         return new PSNodeIterator(m_children, (String) args[0]);
      }
   }

   /**
    * Dispatch to interceptor for some property calls
    *
    * @param proxy the proxy node
    * @param method the method, never <code>null</code>
    * @param args the arguments, never <code>null</code>
    *
    * @return the result
    * @throws IllegalArgumentException
    * @throws IllegalAccessException
    * @throws InvocationTargetException
    * @throws RepositoryException
    * @throws PSCmsException
    * @throws PSFilterException
    * @throws PSAssemblyException
    */
   private Object getProperty(Node proxy, Method method, Object[] args)
         throws IllegalArgumentException, IllegalAccessException,
         InvocationTargetException, RepositoryException, PSCmsException,
         PSAssemblyException, PSFilterException
   {
      String property = null;

      if (args.length == 1 && args[0].getClass().equals(String.class))
      {
         property = (String) args[0];
      }

      if (property.startsWith(NAV_PREFIX))
      {
         return getNavProperty(proxy, property);
      }
      else
      {
         return method.invoke(m_containedNode, args);
      }
   }

   /**
    * Find and return the requisite navigation property
    *
    * @param proxy the proxy node
    * @param property the property name, assumed not <code>null</code> or
    *           empty
    *
    * @return the property, never <code>null</code>
    * @throws RepositoryException
    * @throws PSCmsException
    * @throws PSFilterException
    * @throws PSAssemblyException
    */
   private Property getNavProperty(Node proxy, String property)
         throws RepositoryException, PSCmsException, PSAssemblyException,
         PSFilterException
   {
      switch (property)
      {
         case NAV_AXIS:
            return getAxisProperty();
         case NAV_LANDING_PAGE:
            return getLandingPageProperty();
         case NAV_URL:
            return getLandingPageUrlProperty();
         case NAV_LEAF:
            return getLeafProperty();
         case NAV_SELECTED_IMAGE:
            return getSelectedImageProperty(proxy);
         case NAV_PROXIED_NODE:
            return getProxiedNodeProperty();
         default:
            return null;
      }
   }

   /** Lazily creates and caches the {@code nav:axis} property (#8471). */
   private Property getAxisProperty() throws RepositoryException
   {
      if (m_axisProp == null)
      {
         m_axisProp = new PSProperty(NAV_AXIS, m_containedNode, m_axis
               .name());
      }
      return m_axisProp;
   }

   /** Lazily loads and caches the {@code nav:landingPage} property (#8471). */
   private Property getLandingPageProperty() throws PSCmsException,
         RepositoryException
   {
      if (m_landingPage == null)
      {
         m_landingPage = loadLandingPage();
      }
      return m_landingPage;
   }

   /** Lazily loads and caches the {@code nav:url} property (#8471). */
   private Property getLandingPageUrlProperty() throws RepositoryException,
         PSCmsException, PSAssemblyException
   {
      if (m_landingPageUrl == null)
      {
         m_landingPageUrl = loadLandingPageUrl();
      }
      return m_landingPageUrl;
   }

   /** Lazily creates and caches the {@code nav:leaf} property (#8471). */
   private Property getLeafProperty() throws PSCmsException,
         RepositoryException, PSFilterException
   {
      if (m_isLeaf == null)
      {
         loadNavChildren();
         m_isLeaf = new PSProperty(NAV_LEAF, m_containedNode, m_children
               .size() == 0 ? Boolean.TRUE : Boolean.FALSE);
      }
      return m_isLeaf;
   }

   /**
    * Creates the {@code nav:selectedImage} property (#8471). As before, this
    * is recomputed on every access (no {@code null} cache guard).
    */
   private Property getSelectedImageProperty(Node proxy)
         throws PSCmsException, RepositoryException, PSFilterException
   {
      loadNavChildren();
      m_selectedNavImage = new PSProperty(NAV_SELECTED_IMAGE,
            m_containedNode, m_helper.findSelectedImage(proxy));

      return m_selectedNavImage;
   }

   /** Returns a fresh {@code nav:proxiedNode} property wrapping the contained node (#8471). */
   private Property getProxiedNodeProperty() throws RepositoryException
   {
      return new PSProperty(NAV_PROXIED_NODE, m_containedNode,
            m_containedNode);
   }

   /**
    * Gets all ancestor nodes of the current node.
    *
    * @return the ancestor nodes, where the 1st element is the root node, 2nd
    * element is the direct child node of the root, ... etc. The last element
    * is the direct parent of the current node. It never be <code>null</code>,
    * but may be empty.
    *
    * @throws ItemNotFoundException
    * @throws AccessDeniedException
    * @throws RepositoryException
    */
   private List<Node> getAncestors() throws ItemNotFoundException,
         AccessDeniedException, RepositoryException
   {
      List<Node> ancesters = new ArrayList<>();
      Node node = m_containedNode;
      while (node.getParent() != null)
      {
         ancesters.add(node.getParent());
         node = node.getParent();
      }
      Collections.reverse( ancesters );

      return ancesters;
   }

   private void loadNavChildren() throws PSCmsException, RepositoryException,
         PSFilterException
   {
      if (m_children != null && !m_children.isEmpty())
         return;

      m_children = m_helper.findNavChildren(m_axis, m_containedNode);
   }

   private Property loadLandingPageUrl() throws RepositoryException,
         PSCmsException, PSAssemblyException
   {
      //Default the landing page url to # first.
      m_landingPageUrl = new PSProperty(NAV_URL, m_containedNode,"#");
      PSSectionTypeEnum type = resolveSectionType();

      if(type ==  PSSectionTypeEnum.section || type == PSSectionTypeEnum.sectionlink)
      {
         applySectionLandingPageUrl();
      }
      else if(type == PSSectionTypeEnum.externallink)
      {
         applyExternalLinkUrl();
      }
      return m_landingPageUrl;
   }

   /**
    * Reads the nav section type from the contained node, defaulting to
    * {@link PSSectionTypeEnum#section} when the field is missing or invalid.
    */
   private PSSectionTypeEnum resolveSectionType()
   {
      try
      {
         return PSSectionTypeEnum.valueOf(m_containedNode.getProperty(NAV_TYPE_FIELD).getString());
      }
      catch(Exception e)
      {
         return PSSectionTypeEnum.section;
      }
   }

   private void applySectionLandingPageUrl() throws RepositoryException,
          PSCmsException
   {
      //Load the landing page if needed.
      if(m_landingPage == null)
      {
         m_landingPage = loadLandingPage();
      }
      //If landing page is not null even after loading
      if(m_landingPage != null)
      {
         applyLandingPageLink((IPSNode) m_landingPage.getNode());
      }
   }

   private void applyLandingPageLink(IPSNode node) throws RepositoryException
   {
      PSLegacyGuid cid = (PSLegacyGuid) node.getGuid();
      IPSGuid tid = m_helper.getTemplateForContent(cid);
      if (tid == null)
      {
         return;
      }
      IPSAssemblyService asm = PSAssemblyServiceLocator.getAssemblyService();
      IPSAssemblyResult item = (IPSAssemblyResult) m_helper.getAssemblyItem();
      try
      {
         String url = asm.getLandingPageLink(item, node, tid);
         if (url != null)
         {
            m_landingPageUrl = new PSProperty(NAV_URL, node, url);
         }
      }
      catch (PSAssemblyException e)
      {
         // Landing template does not bind $pagelink (e.g. provisioned
         // blog templates, #8449). Keep the default "#" URL instead
         // of failing nav property access for the whole assembly.
         ms_log.warn(
               "No landing page link for template {}. Error: {}",
               tid,
               PSExceptionUtils.getMessageForLog(e));
      }
   }

   private void applyExternalLinkUrl() throws RepositoryException
   {
      String url = m_containedNode.getProperty(NAV_EXTERNAL_URL_FIELD).getString();
      m_landingPageUrl = new PSProperty(NAV_URL, m_containedNode,url);
   }

   /**
    * Copy a JCR property iterator backing map into a typed {@code Map<String, Property>}
    * without an unchecked {@link Map.Entry} cast.
    */
   static Map<String, Property> copyPropertyMap(Map<?, ?> source)
   {
      Map<String, Property> map = new HashMap<>();
      if (source == null)
      {
         return map;
      }
      for (Map.Entry<?, ?> entry : source.entrySet())
      {
         if (entry.getKey() instanceof String key && entry.getValue() instanceof Property property)
         {
            map.put(key, property);
         }
      }
      return map;
   }

   /**
    * Finds the landing page and returns it as Property object.
    *
    * @return landing page property may be <code>null</code>.
    * @throws PSCmsException
    * @throws RepositoryException
    */
   private Property loadLandingPage() throws PSCmsException,
         RepositoryException
   {
      if (!m_landingPageInitialized )
      {
         m_landingPageInitialized = true;
         m_landingPage = m_helper.findLandingPage(m_containedNode);
      }
      return m_landingPage;
   }

}
